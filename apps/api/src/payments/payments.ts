import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Post,
  Res,
} from "@nestjs/common";
import { ApiCookieAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import type { Response } from "express";
import { z } from "zod";
import {
  money,
  paymentMethods,
  paymentSchema,
  reasonSchema,
  today,
  utcDate,
  type PaymentInput,
} from "@ledgerflow/shared";
import { audit } from "../audit/audit";
import {
  invoiceKey,
  lockInvoice,
  paymentView,
  requireIssued,
} from "../invoices/records";
import { assertAdmin, CurrentActor, type Actor } from "../platform/context";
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

const paymentFilters = pagination.extend({
  method: z.enum(paymentMethods).optional(),
  search: z.string().trim().max(160).optional(),
  status: z.enum(["EFFECTIVE", "REVERSED"]).optional(),
});

@Injectable()
export class PaymentsService {
  constructor(private readonly db: Database) {}
  async list(actor: Actor, page: z.output<typeof paymentFilters>) {
    const where: Prisma.PaymentWhereInput = {
      organizationId: actor.organizationId,
      method: page.method,
    };
    if (page.status)
      where.reversal =
        page.status === "EFFECTIVE" ? { is: null } : { isNot: null };
    if (page.search) {
      const search = { contains: page.search, mode: "insensitive" as const };
      where.OR = [
        { reference: search },
        { invoice: { number: search } },
        { invoice: { customer: { companyName: search } } },
      ];
    }
    const [items, count] = await this.db.$transaction([
      this.db.payment.findMany({
        where,
        ...offset(page),
        orderBy: [
          { paymentDate: "desc" },
          { createdAt: "desc" },
          { id: "desc" },
        ],
        include: {
          reversal: true,
          actor: { select: { name: true } },
          invoice: {
            select: {
              number: true,
              customer: { select: { companyName: true } },
            },
          },
        },
      }),
      this.db.payment.count({ where }),
    ]);
    return pageOf(items.map(paymentView), count, page);
  }

  async record(
    actor: Actor,
    id: string,
    input: PaymentInput,
    idempotencyKey: string,
  ) {
    const parsed = paymentSchema.parse(input);
    if (parsed.paymentDate > today())
      throw new BadRequestException("Payment date cannot be in the future.");
    const amount = money(parsed.amount);
    const fingerprint = createHash("sha256")
      .update(JSON.stringify({ ...parsed, amount }))
      .digest("hex");
    const organizationId = actor.organizationId;
    return this.db.$transaction(async (tx) => {
      const invoice = await lockInvoice(tx, organizationId, id);
      const prior = await tx.payment.findUnique({
        where: {
          organizationId_invoiceId_idempotencyKey: {
            organizationId,
            invoiceId: id,
            idempotencyKey,
          },
        },
        include: { reversal: true },
      });
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new ConflictException(
            "This idempotency key was used for a different payment.",
          );
        return { created: false, payment: paymentView(prior) };
      }
      requireIssued(invoice);
      if (invoice.total.minus(invoice.amountPaid).lt(amount))
        throw new ConflictException("Payment exceeds the outstanding balance.");
      const payment = await tx.payment.create({
        data: {
          ...parsed,
          amount,
          paymentDate: utcDate(parsed.paymentDate),
          organizationId,
          invoiceId: id,
          recordedBy: actor.userId,
          idempotencyKey,
          fingerprint,
        },
      });
      await tx.invoice.update({
        where: invoiceKey(organizationId, id),
        data: { amountPaid: { increment: amount } },
      });
      await audit(tx, actor, "PAYMENT_RECORDED", "Payment", payment.id, {
        invoiceId: id,
        amount,
      });
      return {
        created: true,
        payment: paymentView({ ...payment, reversal: null }),
      };
    });
  }

  async reverse(actor: Actor, id: string, reason: string) {
    assertAdmin(actor);
    const organizationId = actor.organizationId;
    return this.db.$transaction(async (tx) => {
      const where = { organizationId_id: { organizationId, id } };
      const payment = await tx.payment.findUnique({ where });
      if (!payment) throw new NotFoundException("Payment was not found.");
      await lockInvoice(tx, organizationId, payment.invoiceId);
      if (
        await tx.paymentReversal.findUnique({
          where: {
            organizationId_paymentId: { organizationId, paymentId: id },
          },
        })
      ) {
        throw new ConflictException("This payment has already been reversed.");
      }
      const reversal = await tx.paymentReversal.create({
        data: {
          organizationId,
          paymentId: id,
          reason,
          reversedBy: actor.userId,
        },
      });
      await tx.invoice.update({
        where: invoiceKey(organizationId, payment.invoiceId),
        data: { amountPaid: { decrement: payment.amount } },
      });
      await audit(tx, actor, "PAYMENT_REVERSED", "Payment", id, {
        invoiceId: payment.invoiceId,
        amount: payment.amount.toFixed(2),
      });
      return paymentView({ ...payment, reversal });
    });
  }
}

@ApiTags("Payments")
@ApiCookieAuth("ledgerflow_session")
@Controller()
class PaymentsController {
  constructor(private readonly service: PaymentsService) {}
  @Get("payments")
  list(
    @CurrentActor() actor: Actor,
    @Filters(paymentFilters) page: z.output<typeof paymentFilters>,
  ) {
    return this.service.list(actor, page);
  }
  @Post("invoices/:id/payments")
  @ApiHeader({
    name: "Idempotency-Key",
    required: true,
    schema: { type: "string", format: "uuid" },
  })
  @BodyDoc(paymentSchema)
  async record(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Input(paymentSchema) input: PaymentInput,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = z.uuid().safeParse(key);
    if (!result.success)
      throw new BadRequestException(
        "Provide a UUID in the Idempotency-Key header.",
      );
    const resultPayment = await this.service.record(
      actor,
      id,
      input,
      result.data,
    );
    response.status(resultPayment.created ? 201 : 200);
    return resultPayment.payment;
  }
  @Post("payments/:id/reverse")
  @HttpCode(200)
  @BodyDoc(reasonSchema)
  reverse(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Input(reasonSchema) input: z.output<typeof reasonSchema>,
  ) {
    return this.service.reverse(actor, id, input.reason);
  }
}
@Module({
  providers: [PaymentsService],
  controllers: [PaymentsController],
  exports: [PaymentsService],
})
export class PaymentsModule {}
