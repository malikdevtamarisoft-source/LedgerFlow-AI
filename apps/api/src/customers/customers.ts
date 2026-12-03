import {
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  customerSchema,
  money,
  today,
  utcDate,
  type CustomerInput,
} from "@ledgerflow/shared";
import { audit } from "../audit/audit";
import { invoiceView, paymentView } from "../invoices/records";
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
  type PageFilters,
} from "../platform/http";

const customerFilters = pagination.extend({
  search: z.string().trim().max(160).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED", "ALL"]).default("ACTIVE"),
});
const key = (organizationId: string, id: string) => ({
  organizationId_id: { organizationId, id },
});

@Injectable()
export class CustomersService {
  constructor(private readonly db: Database) {}

  async list(actor: Actor, filter: z.output<typeof customerFilters>) {
    const where: Prisma.CustomerWhereInput = {
      organizationId: actor.organizationId,
    };
    if (filter.status !== "ALL")
      where.archivedAt = filter.status === "ACTIVE" ? null : { not: null };
    if (filter.search) {
      const search = { contains: filter.search, mode: "insensitive" as const };
      where.OR = [
        { companyName: search },
        { contactName: search },
        { email: search },
      ];
    }
    const [items, count] = await this.db.$transaction([
      this.db.customer.findMany({
        where,
        ...offset(filter),
        orderBy: [{ companyName: "asc" }, { id: "asc" }],
      }),
      this.db.customer.count({ where }),
    ]);
    return pageOf(items, count, filter);
  }

  async balance(organizationId: string, id: string) {
    const [row] = await this.db.$queryRaw<
      { outstanding: string; overdue: string }[]
    >`
      SELECT COALESCE(SUM(i.total - i."amountPaid"), 0)::text AS outstanding,
        COALESCE(SUM(i.total - i."amountPaid") FILTER (WHERE i."dueDate" < ${utcDate(today())}::date), 0)::text AS overdue
      FROM "Customer" c LEFT JOIN "Invoice" i
        ON i."organizationId" = c."organizationId" AND i."customerId" = c.id AND i.state = 'ISSUED'
      WHERE c."organizationId" = ${organizationId}::uuid AND c.id = ${id}::uuid
      GROUP BY c.id`;
    if (!row) throw new NotFoundException("Customer was not found.");
    return { outstanding: money(row.outstanding), overdue: money(row.overdue) };
  }

  async balanceForAssistant(actor: Actor, companyName: string) {
    const matches = await this.db.customer.findMany({
      where: {
        organizationId: actor.organizationId,
        companyName: { equals: companyName, mode: "insensitive" },
      },
      take: 2,
      select: { id: true, companyName: true },
    });
    if (matches.length !== 1)
      return {
        match: matches.length ? ("ambiguous" as const) : ("missing" as const),
      };
    const [customer] = matches;
    return {
      match: "found" as const,
      ...customer,
      ...(await this.balance(actor.organizationId, customer.id)),
    };
  }

  async detail(actor: Actor, id: string) {
    const customer = await this.db.customer.findUnique({
      where: key(actor.organizationId, id),
    });
    if (!customer) throw new NotFoundException("Customer was not found.");
    return { ...customer, ...(await this.balance(actor.organizationId, id)) };
  }

  async history(
    actor: Actor,
    id: string,
    page: PageFilters,
    resource: "invoices" | "payments",
  ) {
    const organizationId = actor.organizationId;
    if (
      !(await this.db.customer.findUnique({
        where: key(organizationId, id),
        select: { id: true },
      }))
    )
      throw new NotFoundException("Customer was not found.");
    const invoice = { organizationId, customerId: id };
    if (resource === "invoices") {
      const [items, count] = await this.db.$transaction([
        this.db.invoice.findMany({
          where: invoice,
          ...offset(page),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        }),
        this.db.invoice.count({ where: invoice }),
      ]);
      return pageOf(
        items.map((item) => invoiceView(item)),
        count,
        page,
      );
    }
    const where = { organizationId, invoice };
    const [items, count] = await this.db.$transaction([
      this.db.payment.findMany({
        where,
        ...offset(page),
        orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
        include: { reversal: true, invoice: { select: { number: true } } },
      }),
      this.db.payment.count({ where }),
    ]);
    return pageOf(items.map(paymentView), count, page);
  }

  create(actor: Actor, input: CustomerInput) {
    return this.db.$transaction(async (tx) => {
      const customer = await tx.customer.create({
        data: { ...input, organizationId: actor.organizationId },
      });
      await audit(tx, actor, "CUSTOMER_CREATED", "Customer", customer.id);
      return customer;
    });
  }

  async update(actor: Actor, id: string, input: CustomerInput) {
    return this.db.$transaction(async (tx) => {
      const where = key(actor.organizationId, id);
      if (!(await tx.customer.findUnique({ where, select: { id: true } })))
        throw new NotFoundException("Customer was not found.");
      const customer = await tx.customer.update({ where, data: input });
      await audit(tx, actor, "CUSTOMER_UPDATED", "Customer", id);
      return customer;
    });
  }

  async archive(actor: Actor, id: string) {
    return this.db.$transaction(async (tx) => {
      const where = key(actor.organizationId, id);
      const changed = await tx.customer.updateMany({
        where: { id, organizationId: actor.organizationId, archivedAt: null },
        data: { archivedAt: new Date() },
      });
      const customer = await tx.customer.findUnique({ where });
      if (!customer) throw new NotFoundException("Customer was not found.");
      if (changed.count)
        await audit(tx, actor, "CUSTOMER_ARCHIVED", "Customer", id);
      return customer;
    });
  }
}

@ApiTags("Customers")
@ApiCookieAuth("ledgerflow_session")
@Controller("customers")
class CustomersController {
  constructor(private readonly service: CustomersService) {}
  @Get()
  list(
    @CurrentActor() actor: Actor,
    @Filters(customerFilters) filter: z.output<typeof customerFilters>,
  ) {
    return this.service.list(actor, filter);
  }
  @Post()
  @BodyDoc(customerSchema)
  create(
    @CurrentActor() actor: Actor,
    @Input(customerSchema) input: CustomerInput,
  ) {
    return this.service.create(actor, input);
  }
  @Get(":id")
  detail(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.detail(actor, id);
  }
  @Patch(":id")
  @BodyDoc(customerSchema)
  update(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Input(customerSchema) input: CustomerInput,
  ) {
    return this.service.update(actor, id, input);
  }
  @Post(":id/archive")
  archive(@CurrentActor() actor: Actor, @Id() id: string) {
    return this.service.archive(actor, id);
  }
  @Get(":id/invoices")
  invoices(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Filters(pagination) filters: PageFilters,
  ) {
    return this.service.history(actor, id, filters, "invoices");
  }
  @Get(":id/payments")
  payments(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Filters(pagination) filters: PageFilters,
  ) {
    return this.service.history(actor, id, filters, "payments");
  }
}

@Module({
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}
