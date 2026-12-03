import { ConflictException, NotFoundException } from "@nestjs/common";
import {
  type Invoice,
  type InvoiceLine,
  type Payment,
  type PaymentReversal,
  type Prisma,
} from "@prisma/client";
import { invoiceBalances, money, today } from "@ledgerflow/shared";

export const invoiceKey = (organizationId: string, id: string) => ({
  organizationId_id: { organizationId, id },
});

export function invoiceView<T extends Invoice>(invoice: T, asOf = today()) {
  const { issueDate, dueDate, subtotal, tax, total, amountPaid, ...record } =
    invoice;
  return {
    ...record,
    issueDate: today(issueDate),
    dueDate: today(dueDate),
    subtotal: money(subtotal.toString()),
    tax: money(tax.toString()),
    total: money(total.toString()),
    amountPaid: money(amountPaid.toString()),
    ...invoiceBalances(
      invoice.state,
      total.toString(),
      amountPaid.toString(),
      today(dueDate),
      asOf,
    ),
  };
}
export function lineView(line: InvoiceLine) {
  return {
    ...line,
    quantity: line.quantity.toString(),
    unitPrice: money(line.unitPrice.toString()),
    taxRate: money(line.taxRate.toString()),
    subtotal: money(line.subtotal.toString()),
    tax: money(line.tax.toString()),
    total: money(line.total.toString()),
  };
}
export function paymentView<
  T extends Payment & { reversal?: PaymentReversal | null },
>(payment: T) {
  const { fingerprint, idempotencyKey, ...record } = payment;
  void fingerprint;
  void idempotencyKey;
  return {
    ...record,
    amount: money(payment.amount.toString()),
    paymentDate: today(payment.paymentDate),
  };
}
export async function lockInvoice(
  tx: Prisma.TransactionClient,
  organizationId: string,
  id: string,
) {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Invoice" WHERE "organizationId" = ${organizationId}::uuid AND id = ${id}::uuid FOR UPDATE`;
  if (!rows.length) throw new NotFoundException("Invoice was not found.");
  return tx.invoice.findUniqueOrThrow({
    where: invoiceKey(organizationId, id),
  });
}
export function requireIssued(invoice: Invoice) {
  if (invoice.state !== "ISSUED")
    throw new ConflictException("This action requires an issued invoice.");
}
