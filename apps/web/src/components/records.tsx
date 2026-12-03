"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import type { Invoice, Payment } from "../lib/types";
import { currency, formatDate, label } from "../lib/format";
import { Badge, Empty, InvoiceStatus } from "./ui";

export function SearchBox({
  value,
  setValue,
  title,
}: {
  value: string;
  setValue: (value: string) => void;
  title: string;
}) {
  return (
    <label className="search-box">
      <Search size={17} />
      <span className="sr-only">{title}</span>
      <input
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={title}
      />
    </label>
  );
}

export function InvoiceTable({
  invoices,
  showCustomer = true,
}: {
  invoices: Invoice[];
  showCustomer?: boolean;
}) {
  if (!invoices.length)
    return (
      <Empty
        title="No invoices found"
        text="Invoices matching the current filters will appear here."
      />
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Invoice</th>
            {showCustomer && <th>Customer</th>}
            <th>Issued</th>
            <th>Due</th>
            <th>Status</th>
            <th className="align-right">Total</th>
            <th className="align-right">Open balance</th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr key={invoice.id}>
              <td>
                <Link className="table-link" href={"/invoices/" + invoice.id}>
                  {invoice.number ?? "Draft · " + invoice.id.slice(0, 6)}
                </Link>
              </td>
              {showCustomer && <td>{invoice.customer?.companyName}</td>}
              <td>{formatDate(invoice.issueDate)}</td>
              <td>{formatDate(invoice.dueDate)}</td>
              <td>
                <InvoiceStatus invoice={invoice} />
              </td>
              <td className="align-right numeric">{currency(invoice.total)}</td>
              <td className="align-right numeric">
                {currency(invoice.outstanding)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PaymentTable({
  payments,
  showInvoice = true,
  onReverse,
}: {
  payments: Payment[];
  showInvoice?: boolean;
  onReverse?: (payment: Payment) => void;
}) {
  if (!payments.length)
    return (
      <Empty
        title="No payments found"
        text="Recorded payments will appear here."
      />
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {showInvoice && <th>Invoice</th>}
            <th>Payment date</th>
            <th>Method</th>
            <th>Reference</th>
            <th>Status</th>
            <th className="align-right">Amount</th>
            {onReverse && (
              <th>
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id}>
              {showInvoice && (
                <td>
                  <Link
                    className="table-link"
                    href={"/invoices/" + payment.invoiceId}
                  >
                    {payment.invoice?.number ?? "View invoice"}
                  </Link>
                  {payment.invoice?.customer?.companyName && (
                    <small className="table-secondary">
                      {payment.invoice.customer.companyName}
                    </small>
                  )}
                </td>
              )}
              <td>
                {formatDate(payment.paymentDate)}
                {payment.actor && (
                  <small className="table-secondary">
                    {payment.actor.name}
                  </small>
                )}
              </td>
              <td>{label(payment.method)}</td>
              <td>
                {payment.reference || "—"}
                {payment.notes && (
                  <small className="table-secondary wrapped">
                    {payment.notes}
                  </small>
                )}
              </td>
              <td>
                {payment.reversal ? (
                  <>
                    <Badge tone="neutral">Reversed</Badge>
                    <small className="table-secondary wrapped">
                      {payment.reversal.reason}
                    </small>
                  </>
                ) : (
                  <Badge tone="green">Recorded</Badge>
                )}
              </td>
              <td className="align-right numeric">
                {currency(payment.amount)}
              </td>
              {onReverse && (
                <td>
                  {!payment.reversal && (
                    <button
                      className="button secondary small"
                      type="button"
                      onClick={() => onReverse(payment)}
                    >
                      Reverse
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
