import {
  ConflictException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { ApiCookieAuth, ApiProduces, ApiTags } from "@nestjs/swagger";
import type { Prisma, Customer, Organization } from "@prisma/client";
import { z } from "zod";
import {
  calculateInvoice,
  dateOffset,
  dateSchema,
  invoiceSchema,
  paymentStates,
  reasonSchema,
  states,
  today,
  utcDate,
  type InvoiceInput,
} from "@ledgerflow/shared";
import { audit } from "../audit/audit";
import { CurrentActor, type Actor } from "../platform/context";
import { Database } from "../platform/database";
import {
  BodyDoc,
  Filters,
  Id,
  Input,
  offset,
  pageOf,
  pagination,
} from "../platform/http";
import {
  invoiceKey,
  invoiceView,
  lineView,
  lockInvoice,
  paymentView,
  requireIssued,
} from "./records";
import { invoicePdf } from "./pdf";

const invoiceFilters = pagination
  .extend({
    search: z.string().trim().max(160).optional(),
    status: z.enum(states).optional(),
    paymentStatus: z.enum(paymentStates).optional(),
    overdue: z.enum(["true", "false"]).optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    customerId: z.uuid().optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "End date cannot precede start date",
  });
const customerSummary = { select: { id: true, companyName: true } } as const;

function billingSnapshot(entity: Customer | Organization) {
  return {
    name: "companyName" in entity ? entity.companyName : entity.name,
    email: entity.email,
    address: entity.address,
    country: entity.country,
    taxId: entity.taxId,
  };
}

@Injectable()
export class InvoicesService {
  constructor(private readonly db: Database) {}

  async list(actor: Actor, filter: z.output<typeof invoiceFilters>) {
    const where: Prisma.InvoiceWhereInput = {
      organizationId: actor.organizationId,
      state: filter.status,
      customerId: filter.customerId,
    };
    const filters: Prisma.InvoiceWhereInput[] = [];
    const asOf = today();
    if (filter.search) {
      const search = { contains: filter.search, mode: "insensitive" as const };
      where.OR = [{ number: search }, { customer: { companyName: search } }];
    }
    if (filter.from || filter.to)
      where.issueDate = {
        ...(filter.from ? { gte: utcDate(filter.from) } : {}),
        ...(filter.to ? { lte: utcDate(filter.to) } : {}),
      };
    const outstanding = {
      state: "ISSUED" as const,
      total: { gt: this.db.invoice.fields.amountPaid },
    };
    if (filter.overdue === "true")
      filters.push({ ...outstanding, dueDate: { lt: utcDate(asOf) } });
    if (filter.overdue === "false")
      filters.push({ NOT: { ...outstanding, dueDate: { lt: utcDate(asOf) } } });
    if (filter.paymentStatus === "UNPAID")
      filters.push({ ...outstanding, amountPaid: 0 });
    if (filter.paymentStatus === "PARTIALLY_PAID")
      filters.push({ ...outstanding, amountPaid: { gt: 0 } });
    if (filter.paymentStatus === "PAID")
      filters.push({
        state: "ISSUED",
        total: { equals: this.db.invoice.fields.amountPaid },
      });
    where.AND = filters;
    const [items, count] = await this.db.$transaction([
      this.db.invoice.findMany({
        where,
        ...offset(filter),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { customer: customerSummary },
      }),
      this.db.invoice.count({ where }),
    ]);
    return pageOf(
      items.map((item) => invoiceView(item, asOf)),
      count,
      filter,
    );
  }

  async detail(actor: Actor, id: string) {
    const invoice = await this.db.invoice.findUnique({
      where: invoiceKey(actor.organizationId, id),
      include: {
        customer: customerSummary,
        lines: { orderBy: { position: "asc" } },
        payments: {
          orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
          include: { reversal: true, actor: { select: { name: true } } },
        },
      },
    });
    if (!invoice) throw new NotFoundException("Invoice was not found.");
    return {
      ...invoiceView(invoice),
      lines: invoice.lines.map(lineView),
      payments: invoice.payments.map(paymentView),
    };
  }

  async create(actor: Actor, input: InvoiceInput) {
    return this.db.$transaction((tx) => this.createWithin(tx, actor, input));
  }

  private async createWithin(
    tx: Prisma.TransactionClient,
    actor: Actor,
    input: InvoiceInput,
  ) {
    const { lines, data } = await this.draftValues(tx, actor, input);
    const invoice = await tx.invoice.create({
      data: { ...data, organizationId: actor.organizationId },
    });
    await tx.invoiceLine.createMany({
      data: lines.map((line) => ({
        ...line,
        organizationId: actor.organizationId,
        invoiceId: invoice.id,
      })),
    });
    await audit(tx, actor, "INVOICE_CREATED", "Invoice", invoice.id);
    return invoiceView(invoice);
  }

  async update(actor: Actor, id: string, input: InvoiceInput) {
    return this.db.$transaction(async (tx) => {
      const existing = await lockInvoice(tx, actor.organizationId, id);
      if (existing.state !== "DRAFT")
        throw new ConflictException("Only draft invoices can be edited.");
      const { lines, data } = await this.draftValues(tx, actor, input);
      await tx.invoiceLine.deleteMany({
        where: { organizationId: actor.organizationId, invoiceId: id },
      });
      await tx.invoiceLine.createMany({
        data: lines.map((line) => ({
          ...line,
          organizationId: actor.organizationId,
          invoiceId: id,
        })),
      });
      const invoice = await tx.invoice.update({
        where: invoiceKey(actor.organizationId, id),
        data,
      });
      await audit(tx, actor, "INVOICE_DRAFT_UPDATED", "Invoice", id);
      return invoiceView(invoice);
    });
  }

  private async draftValues(
    tx: Prisma.TransactionClient,
    actor: Actor,
    input: InvoiceInput,
  ) {
    const parsed = invoiceSchema.parse(input);
    await this.activeCustomer(tx, actor.organizationId, parsed.customerId);
    const { lines, ...totals } = calculateInvoice(parsed.lines);
    return {
      lines,
      data: {
        ...totals,
        customerId: parsed.customerId,
        issueDate: utcDate(parsed.issueDate),
        dueDate: utcDate(parsed.dueDate),
        notes: parsed.notes,
      },
    };
  }

  private async activeCustomer(
    tx: Prisma.TransactionClient,
    organizationId: string,
    customerId: string,
  ) {
    const [customer] = await tx.$queryRaw<Customer[]>`SELECT * FROM "Customer"
      WHERE "organizationId" = ${organizationId}::uuid AND id = ${customerId}::uuid FOR SHARE`;
    if (!customer) throw new NotFoundException("Customer was not found.");
    if (customer.archivedAt)
      throw new ConflictException("Select an active customer.");
    return customer;
  }

  async issue(actor: Actor, id: string) {
    return this.db.$transaction(async (tx) => {
      const invoice = await lockInvoice(tx, actor.organizationId, id);
      if (invoice.state !== "DRAFT")
        throw new ConflictException("Only draft invoices can be issued.");
      if (
        !(await tx.invoiceLine.count({
          where: { organizationId: actor.organizationId, invoiceId: id },
        }))
      ) {
        throw new ConflictException("The invoice requires at least one line.");
      }
      const customer = await this.activeCustomer(
        tx,
        actor.organizationId,
        invoice.customerId,
      );
      const organization = await tx.organization.findUniqueOrThrow({
        where: { id: actor.organizationId },
      });
      const year = invoice.issueDate.getUTCFullYear();
      const [sequence] = await tx.$queryRaw<{ lastNumber: number }[]>`
        INSERT INTO "InvoiceSequence" ("organizationId", year, "lastNumber")
        VALUES (${actor.organizationId}::uuid, ${year}, 1)
        ON CONFLICT ("organizationId", year)
        DO UPDATE SET "lastNumber" = "InvoiceSequence"."lastNumber" + 1
        RETURNING "lastNumber"`;
      const number =
        "INV-" +
        year.toString().padStart(4, "0") +
        "-" +
        String(sequence.lastNumber).padStart(6, "0");
      const issued = await tx.invoice.update({
        where: invoiceKey(actor.organizationId, id),
        data: {
          number,
          state: "ISSUED",
          customerSnapshot: billingSnapshot(customer),
          organizationSnapshot: billingSnapshot(organization),
        },
      });
      await audit(tx, actor, "INVOICE_ISSUED", "Invoice", id, { number });
      return invoiceView(issued);
    });
  }

  async duplicate(actor: Actor, id: string) {
    return this.db.$transaction(async (tx) => {
      const source = await lockInvoice(tx, actor.organizationId, id);
      const lines = await tx.invoiceLine.findMany({
        where: { organizationId: actor.organizationId, invoiceId: id },
        orderBy: { position: "asc" },
      });
      const issueDate = today();
      const dueDays = Math.round(
        (source.dueDate.getTime() - source.issueDate.getTime()) / 86_400_000,
      );
      const dueDate = dateOffset(issueDate, dueDays);
      if (!dateSchema.safeParse(dueDate).success) {
        throw new ConflictException(
          "The original payment terms extend beyond the supported dates.",
        );
      }
      return this.createWithin(tx, actor, {
        customerId: source.customerId,
        issueDate,
        dueDate,
        notes: source.notes,
        lines: lines.map((line) => ({
          description: line.description,
          quantity: line.quantity.toString(),
          unitPrice: line.unitPrice.toString(),
          taxRate: line.taxRate.toString(),
        })),
      });
    });
  }

  async cancel(actor: Actor, id: string, reason: string) {
    return this.db.$transaction(async (tx) => {
      const invoice = await lockInvoice(tx, actor.organizationId, id);
      requireIssued(invoice);
      if (!invoice.amountPaid.isZero())
        throw new ConflictException(
          "Reverse effective payments before cancelling this invoice.",
        );
      const cancelled = await tx.invoice.update({
        where: invoiceKey(actor.organizationId, id),
        data: { state: "CANCELLED", cancellationReason: reason },
      });
      await audit(tx, actor, "INVOICE_CANCELLED", "Invoice", id);
      return invoiceView(cancelled);
    });
  }

  async pdf(actor: Actor, id: string) {
    const invoice = await this.detail(actor, id);
    if (
      !invoice.number ||
      !invoice.customerSnapshot ||
      !invoice.organizationSnapshot
    )
      throw new ConflictException("Issue the invoice before exporting it.");
    return new StreamableFile(
      invoicePdf({ ...invoice, number: invoice.number }),
      {
        type: "application/pdf",
        disposition: 'attachment; filename="' + invoice.number + '.pdf"',
      },
    );
  }

  async overdueForAssistant(actor: Actor, minimumDays: number, limit: number) {
    const cutoff = utcDate(dateOffset(today(), 1 - minimumDays));
    const rows = await this.db.invoice.findMany({
      where: {
        organizationId: actor.organizationId,
        state: "ISSUED",
        dueDate: { lt: cutoff },
        total: { gt: this.db.invoice.fields.amountPaid },
      },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: limit,
      select: {
        id: true,
        number: true,
        dueDate: true,
        total: true,
        amountPaid: true,
        customer: { select: { companyName: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      customer: row.customer.companyName,
      dueDate: today(row.dueDate),
      outstanding: row.total.minus(row.amountPaid).toFixed(2),
    }));
  }

  async forAssistant(actor: Actor, number: string) {
    const invoice = await this.db.invoice.findUnique({
      where: {
        organizationId_number: { organizationId: actor.organizationId, number },
      },
      include: { customer: { select: { companyName: true } } },
    });
    if (!invoice) return null;
    const view = invoiceView(invoice);
    return {
      id: view.id,
      number: view.number,
      customer: view.customer.companyName,
      dueDate: view.dueDate,
      state: view.state,
      paymentStatus: view.paymentStatus,
      overdue: view.overdue,
      total: view.total,
      outstanding: view.outstanding,
      currency: view.currency,
    };
  }
}

@ApiTags("Invoices")
@ApiCookieAuth("ledgerflow_session")
@Controller("invoices")
class InvoicesController {
  constructor(private readonly service: InvoicesService) {}
  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Filters(invoiceFilters) filter: z.output<typeof invoiceFilters>,
  ) {
    return this.service.list(actor, filter);
  }
  @Post()
  @BodyDoc(invoiceSchema)
  create(
    @CurrentActor() actor: Actor,
    @Input(invoiceSchema) input: InvoiceInput,
  ) {
    return this.service.create(actor, input);
  }
  @Get(":id")
  detail(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.detail(actor, id);
  }
  @Patch(":id")
  @BodyDoc(invoiceSchema)
  update(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Input(invoiceSchema) input: InvoiceInput,
  ) {
    return this.service.update(actor, id, input);
  }
  @Post(":id/issue")
  issue(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.issue(actor, id);
  }
  @Post(":id/cancel")
  @BodyDoc(reasonSchema)
  cancel(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Input(reasonSchema) input: z.output<typeof reasonSchema>,
  ) {
    return this.service.cancel(actor, id, input.reason);
  }
  @Post(":id/duplicate")
  duplicate(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.duplicate(actor, id);
  }
  @Get(":id/pdf")
  @ApiProduces("application/pdf")
  pdf(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.pdf(actor, id);
  }
}

@Module({
  controllers: [InvoicesController],
  providers: [InvoicesService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
