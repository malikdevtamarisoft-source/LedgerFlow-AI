import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import {
  agingBuckets,
  agingThresholds,
  money,
  today,
  utcDate,
} from "@ledgerflow/shared";
import { invoiceView, paymentView } from "../invoices/records";
import { CurrentActor, type Actor } from "../platform/context";
import { Database } from "../platform/database";

type SummaryRow = {
  invoiced: string;
  collected: string;
  outstanding: string;
  overdue: string;
  issuedCount: number;
  overdueCount: number;
  unpaidCount: number;
  partialCount: number;
  paidCount: number;
};
type AgingRow = {
  bucket: (typeof agingBuckets)[number];
  amount: string;
  count: number;
};

@Injectable()
export class DashboardService {
  constructor(private readonly db: Database) {}
  async financialSummary(actor: Actor) {
    const asOf = today();
    const [summary] = await this.db.$queryRaw<SummaryRow[]>`
      SELECT COALESCE(SUM(total), 0)::text AS invoiced,
        COALESCE(SUM("amountPaid"), 0)::text AS collected,
        COALESCE(SUM(total - "amountPaid"), 0)::text AS outstanding,
        COALESCE(SUM(total - "amountPaid") FILTER (WHERE "dueDate" < ${utcDate(asOf)}::date), 0)::text AS overdue,
        COUNT(*)::integer AS "issuedCount",
        COUNT(*) FILTER (WHERE "dueDate" < ${utcDate(asOf)}::date AND total > "amountPaid")::integer AS "overdueCount",
        COUNT(*) FILTER (WHERE "amountPaid" = 0 AND total > 0)::integer AS "unpaidCount",
        COUNT(*) FILTER (WHERE "amountPaid" > 0 AND total > "amountPaid")::integer AS "partialCount",
        COUNT(*) FILTER (WHERE total = "amountPaid")::integer AS "paidCount"
      FROM "Invoice" WHERE "organizationId" = ${actor.organizationId}::uuid AND state = 'ISSUED'`;
    return {
      ...summary,
      invoiced: money(summary.invoiced),
      collected: money(summary.collected),
      outstanding: money(summary.outstanding),
      overdue: money(summary.overdue),
      currency: "EUR",
      asOf,
    };
  }

  async summary(actor: Actor) {
    const organizationId = actor.organizationId;
    const [totals, recentInvoices, recentPayments, topCustomers] =
      await Promise.all([
        this.financialSummary(actor),
        this.db.invoice.findMany({
          where: { organizationId, state: "ISSUED" },
          take: 5,
          orderBy: [
            { issueDate: "desc" },
            { createdAt: "desc" },
            { id: "desc" },
          ],
          include: { customer: { select: { companyName: true } } },
        }),
        this.db.payment.findMany({
          where: { organizationId },
          take: 5,
          orderBy: [
            { paymentDate: "desc" },
            { createdAt: "desc" },
            { id: "desc" },
          ],
          include: {
            reversal: true,
            invoice: {
              select: {
                number: true,
                customer: { select: { companyName: true } },
              },
            },
          },
        }),
        this.topCustomers(actor),
      ]);
    return {
      ...totals,
      recentInvoices: recentInvoices.map((invoice) =>
        invoiceView(invoice, totals.asOf),
      ),
      recentPayments: recentPayments.map(paymentView),
      topCustomers,
    };
  }

  async topCustomers(actor: Actor) {
    const rows = await this.db.$queryRaw<
      { id: string; companyName: string; outstanding: string }[]
    >`
      SELECT c.id, c."companyName", SUM(i.total - i."amountPaid")::text AS outstanding
      FROM "Invoice" i JOIN "Customer" c ON i."customerId" = c.id AND i."organizationId" = c."organizationId"
      WHERE i."organizationId" = ${actor.organizationId}::uuid AND i.state = 'ISSUED' AND i.total > i."amountPaid"
      GROUP BY c.id, c."companyName"
      ORDER BY SUM(i.total - i."amountPaid") DESC, c.id LIMIT 8`;
    return rows.map((row) => ({ ...row, outstanding: money(row.outstanding) }));
  }

  async trends(actor: Actor) {
    const organizationId = actor.organizationId;
    const start = utcDate(today().slice(0, 7) + "-01");
    start.setUTCMonth(start.getUTCMonth() - 5);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 6);
    const rows = await this.db.$queryRaw<
      { month: string; invoiced: string; collected: string }[]
    >`
      WITH months AS (
        SELECT generate_series(${start}::date, ${end}::date - INTERVAL '1 month', INTERVAL '1 month')::date AS month
      ), issued AS (
        SELECT date_trunc('month', "issueDate")::date AS month, SUM(total) AS amount
        FROM "Invoice" WHERE "organizationId" = ${organizationId}::uuid AND state = 'ISSUED' AND "issueDate" >= ${start}::date AND "issueDate" < ${end}::date
        GROUP BY 1
      ), payments AS (
        SELECT date_trunc('month', p."paymentDate")::date AS month, SUM(p.amount) AS amount
        FROM "Payment" p
        LEFT JOIN "PaymentReversal" r ON r."organizationId" = p."organizationId" AND r."paymentId" = p.id
        WHERE p."organizationId" = ${organizationId}::uuid AND r.id IS NULL AND p."paymentDate" >= ${start}::date AND p."paymentDate" < ${end}::date
        GROUP BY 1
      )
      SELECT to_char(m.month, 'YYYY-MM') AS month, COALESCE(i.amount, 0)::text AS invoiced, COALESCE(p.amount, 0)::text AS collected
      FROM months m LEFT JOIN issued i USING (month) LEFT JOIN payments p USING (month) ORDER BY m.month`;
    return rows.map((row) => ({
      ...row,
      invoiced: money(row.invoiced),
      collected: money(row.collected),
    }));
  }

  async aging(actor: Actor) {
    const asOf = utcDate(today());
    const rows = await this.db.$queryRaw<AgingRow[]>`
      SELECT CASE
        WHEN days <= ${agingThresholds[0]} THEN 'NOT_DUE'
        WHEN days <= ${agingThresholds[1]} THEN 'DAYS_1_30'
        WHEN days <= ${agingThresholds[2]} THEN 'DAYS_31_60'
        WHEN days <= ${agingThresholds[3]} THEN 'DAYS_61_90'
        ELSE 'DAYS_91_PLUS' END AS bucket,
        SUM(balance)::text AS amount, COUNT(*)::integer AS count
      FROM (SELECT ${asOf}::date - "dueDate" AS days, total - "amountPaid" AS balance FROM "Invoice"
        WHERE "organizationId" = ${actor.organizationId}::uuid AND state = 'ISSUED' AND total > "amountPaid") i
      GROUP BY 1`;
    return agingBuckets.map((bucket) => {
      const row = rows.find((row) => row.bucket === bucket);
      return {
        bucket,
        amount: money(row?.amount ?? "0"),
        count: row?.count ?? 0,
      };
    });
  }
}

@ApiTags("Dashboard")
@ApiCookieAuth("ledgerflow_session")
@Controller("dashboard")
class DashboardController {
  constructor(private readonly service: DashboardService) {}
  @Get("summary")
  summary(@CurrentActor() actor: Actor) {
    return this.service.summary(actor);
  }
  @Get("trends")
  trends(@CurrentActor() actor: Actor) {
    return this.service.trends(actor);
  }
  @Get("receivables-aging")
  aging(@CurrentActor() actor: Actor) {
    return this.service.aging(actor);
  }
}
@Module({
  providers: [DashboardService],
  controllers: [DashboardController],
  exports: [DashboardService],
})
export class DashboardModule {}
