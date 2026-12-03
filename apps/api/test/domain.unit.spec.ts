import {
  agingBucket,
  calculateInvoice,
  invoiceBalances,
  invoiceSchema,
  lineSchema,
  paymentSchema,
} from "@ledgerflow/shared";
import { DemoPlanner, toolSchemas } from "../src/ai/ai";
import { assertAdmin, type Actor } from "../src/platform/context";

const line = {
  description: "Advisory",
  quantity: "1",
  unitPrice: "0.05",
  taxRate: "10",
};
const customerId = "10000000-0000-4000-8000-000000000001";
const invoice = {
  customerId,
  issueDate: "2026-08-01",
  dueDate: "2026-09-01",
  lines: [line],
};
const actor = { userId: customerId, organizationId: customerId, sessionId: "" };

describe("Receivables rules", () => {
  test("BR-INV-001 rounds line subtotal and tax with half-up precision before summation", () => {
    expect(
      calculateInvoice([
        line,
        { ...line, quantity: "1.5", unitPrice: "0.01", taxRate: "20" },
      ]),
    ).toMatchObject({
      subtotal: "0.07",
      tax: "0.01",
      total: "0.08",
      lines: [
        { subtotal: "0.05", tax: "0.01", total: "0.06" },
        { subtotal: "0.02", tax: "0.00", total: "0.02" },
      ],
    });
    expect(
      calculateInvoice([
        {
          ...line,
          quantity: "99999.999",
          unitPrice: "9999999999.99",
          taxRate: "100",
        },
      ]).total,
    ).toBe("1999999979998000.00");
  });
  test.each([
    { quantity: "0" },
    { quantity: "text" },
    { quantity: "1e2" },
    { unitPrice: "-1" },
    { unitPrice: "2.005" },
    { taxRate: "101" },
    { taxRate: "NaN" },
  ])("BR-INV-001 rejects invalid money or quantity %o", (patch) => {
    expect(lineSchema.safeParse({ ...line, ...patch }).success).toBe(false);
  });
  test("BR-INV-001 validates lines and calendar dates", () => {
    expect(invoiceSchema.safeParse(invoice).success).toBe(true);
    expect(invoiceSchema.safeParse({ ...invoice, lines: [] }).success).toBe(
      false,
    );
    expect(
      invoiceSchema.safeParse({ ...invoice, issueDate: "2026-02-30" }).success,
    ).toBe(false);
    expect(
      invoiceSchema.safeParse({ ...invoice, dueDate: "2026-07-31" }).success,
    ).toBe(false);
  });
  test("BR-PAY-001 requires a positive fixed-point amount", () => {
    const payment = { paymentDate: "2026-01-01", method: "CASH" };
    expect(
      paymentSchema.safeParse({ ...payment, amount: "1.01" }).success,
    ).toBe(true);
    for (const amount of ["0", "-4", "not currency", "1e2", "1.001", 20])
      expect(paymentSchema.safeParse({ ...payment, amount }).success).toBe(
        false,
      );
  });
  test("BR-INV-004 payment status and overdue are independent", () => {
    expect(
      invoiceBalances("ISSUED", "120", "30", "2026-04-01", "2026-04-02"),
    ).toEqual({
      outstanding: "90.00",
      paymentStatus: "PARTIALLY_PAID",
      overdue: true,
    });
    expect(
      invoiceBalances("ISSUED", "120", "30", "2026-04-02", "2026-04-02")
        .overdue,
    ).toBe(false);
    expect(
      invoiceBalances("ISSUED", "120", "120", "2026-04-01", "2026-04-02"),
    ).toEqual({ outstanding: "0.00", paymentStatus: "PAID", overdue: false });
    for (const state of ["CANCELLED", "DRAFT"] as const)
      expect(
        invoiceBalances(state, "120", "0", "2026-04-01", "2026-04-02"),
      ).toEqual({ outstanding: "0.00", paymentStatus: null, overdue: false });
  });
  test.each([
    ["2026-06-01", "NOT_DUE"],
    ["2026-05-31", "DAYS_1_30"],
    ["2026-05-02", "DAYS_1_30"],
    ["2026-05-01", "DAYS_31_60"],
    ["2026-04-02", "DAYS_31_60"],
    ["2026-04-01", "DAYS_61_90"],
    ["2026-03-03", "DAYS_61_90"],
    ["2026-03-02", "DAYS_91_PLUS"],
  ])("BR-DASH-001 ages %s into %s", (due, bucket) =>
    expect(agingBucket(due, "2026-06-01")).toBe(bucket),
  );
  test("BR-SEC-002 reserves administrator operations to administrators", () => {
    expect(() =>
      assertAdmin({ ...actor, role: "MEMBER" } satisfies Actor),
    ).toThrow("Administrator access is required.");
    expect(() => assertAdmin({ ...actor, role: "ADMIN" })).not.toThrow();
  });
  test("BR-AI-001 validates allowlisted arguments and uses strict overdue routing", async () => {
    expect(
      toolSchemas.listOverdueInvoices.safeParse({ minimumDays: 31, limit: 11 })
        .success,
    ).toBe(false);
    expect(
      toolSchemas.getInvoiceDetails.safeParse({
        number: "INV-2026-000001",
        organizationId: customerId,
      }).success,
    ).toBe(false);
    expect(
      toolSchemas.getMonthlyCollections.safeParse({ month: "2026-13" }).success,
    ).toBe(false);
    expect(
      await new DemoPlanner().plan("Show invoices more than 30 days overdue"),
    ).toEqual([
      { name: "listOverdueInvoices", args: { minimumDays: 31, limit: 10 } },
    ]);
  });
});
