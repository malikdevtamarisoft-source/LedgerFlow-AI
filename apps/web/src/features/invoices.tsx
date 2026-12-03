"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  calculateInvoice,
  dateOffset,
  invoiceSchema,
  lineSchema,
  paymentStates,
  reasonSchema,
  states,
  today,
  type InvoiceInput,
  type InvoiceLineInput,
} from "@ledgerflow/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Copy,
  Download,
  Pencil,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import type { z } from "zod";
import { useData, useWorkspace } from "../components/providers";
import { InvoiceTable, PaymentTable, SearchBox } from "../components/records";
import {
  Empty,
  ErrorBox,
  Field,
  Heading,
  InvoiceStatus,
  Modal,
  Pagination,
  Skeleton,
} from "../components/ui";
import {
  api,
  apiResponse,
  errorMessage,
  queryPath,
  requestBody,
} from "../lib/api";
import { currency, formatDate, label } from "../lib/format";
import type { Customer, Invoice, Page, Payment } from "../lib/types";
import { PaymentForm, Reversal } from "./payments";

export function Invoices() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [overdue, setOverdue] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const query = useData<Page<Invoice>>(
    queryPath("/invoices", {
      page,
      search: useDeferredValue(search),
      status,
      paymentStatus,
      overdue,
      from,
      to,
    }),
  );
  return (
    <>
      <Heading
        title="Invoices"
        subtitle="Create invoices, track balances, and follow up on overdue payments."
      >
        <Link className="button primary" href="/invoices/new">
          <Plus size={17} /> New invoice
        </Link>
      </Heading>
      <section className="card table-card">
        <div className="filter-bar">
          <SearchBox
            title="Search invoices"
            value={search}
            setValue={(value) => {
              setSearch(value);
              setPage(1);
            }}
          />
          <select
            aria-label="Invoice state"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All lifecycle states</option>
            {states.map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
          <select
            aria-label="Payment status"
            value={paymentStatus}
            onChange={(event) => {
              setPaymentStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All payment states</option>
            {paymentStates.map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={overdue === "true"}
              onChange={(event) => {
                setOverdue(event.target.checked ? "true" : "");
                setPage(1);
              }}
            />{" "}
            Overdue only
          </label>
          <div className="date-filters">
            <label>
              From{" "}
              <input
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              To{" "}
              <input
                type="date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPage(1);
                }}
              />
            </label>
          </div>
        </div>
        {query.error ? (
          <ErrorBox
            message={errorMessage(query.error)}
            retry={() => void query.refetch()}
          />
        ) : !query.data ? (
          <Skeleton />
        ) : (
          <>
            <InvoiceTable invoices={query.data.items} />
            <Pagination
              page={page}
              limit={query.data.limit}
              total={query.data.total}
              setPage={setPage}
            />
          </>
        )}
      </section>
    </>
  );
}

const newLine: InvoiceLineInput = {
  description: "",
  quantity: "1",
  unitPrice: "",
  taxRate: "20",
};
export function InvoiceEditor({
  id,
  initialCustomer,
}: {
  id?: string;
  initialCustomer?: string;
}) {
  const query = useData<Invoice>("/invoices/" + id, Boolean(id));
  if (!id) return <InvoiceForm initialCustomer={initialCustomer} />;
  if (query.error)
    return (
      <ErrorBox
        message={errorMessage(query.error)}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <Skeleton />;
  if (query.data.state !== "DRAFT")
    return (
      <>
        <ErrorBox message="Only draft invoices can be edited." />
        <Link className="back-link" href={"/invoices/" + id}>
          Back to invoice
        </Link>
      </>
    );
  return <InvoiceForm invoice={query.data} />;
}

function InvoiceForm({
  invoice,
  initialCustomer,
}: {
  invoice?: Invoice;
  initialCustomer?: string;
}) {
  const { account, notify } = useWorkspace();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [error, setError] = useState("");
  const [issue, setIssue] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const issueDate = today();
  const form = useForm<z.input<typeof invoiceSchema>, unknown, InvoiceInput>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: invoice
      ? {
          customerId: invoice.customerId,
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          notes: invoice.notes,
          lines: invoice.lines?.map(
            ({ description, quantity, unitPrice, taxRate }) => ({
              description,
              quantity,
              unitPrice,
              taxRate,
            }),
          ) ?? [newLine],
        }
      : {
          customerId: initialCustomer ?? "",
          issueDate,
          dueDate: dateOffset(issueDate, 30),
          notes: "",
          lines: [newLine],
        },
  });
  const selectedId = form.watch("customerId");
  const customerList = useData<Page<Customer>>(
    queryPath("/customers", {
      search: useDeferredValue(customerSearch),
      limit: 100,
    }),
  );
  const selected = useData<Customer>(
    "/customers/" + selectedId,
    Boolean(selectedId),
  );
  const customers = customerList.data?.items ?? [];
  const options =
    selected.data && !customers.some((item) => item.id === selected.data?.id)
      ? [selected.data, ...customers]
      : customers;
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const values = form.watch("lines").flatMap((line) => {
    const parsed = lineSchema.safeParse({
      ...line,
      description: line.description || "Invoice line",
    });
    return parsed.success ? [parsed.data] : [];
  });
  const preview = calculateInvoice(values);
  const save = (issueAfterSave: boolean) =>
    form.handleSubmit(
      async (input) => {
        setError("");
        let created: Invoice | undefined;
        try {
          created = await api<Invoice>(
            invoice ? "/invoices/" + invoice.id : "/invoices",
            account.organizationId,
            requestBody(invoice ? "PATCH" : "POST", input),
          );
          if (issueAfterSave)
            await api(
              "/invoices/" + created.id + "/issue",
              account.organizationId,
              requestBody("POST"),
            );
          notify(issueAfterSave ? "Invoice issued" : "Draft saved");
          await queryClient.invalidateQueries({
            queryKey: [account.organizationId],
          });
          router.push("/invoices/" + created.id);
        } catch (failure) {
          setIssue(false);
          if (created && !invoice) {
            notify("Draft saved. Issue failed: " + errorMessage(failure));
            await queryClient.invalidateQueries({
              queryKey: [account.organizationId],
            });
            router.push("/invoices/" + created.id);
          } else setError(errorMessage(failure));
        }
      },
      () => {
        setIssue(false);
        setError("Check the invoice fields and try again.");
      },
    );
  const errors = form.formState.errors;
  return (
    <>
      <Link
        className="back-link"
        href={invoice ? "/invoices/" + invoice.id : "/invoices"}
      >
        <ArrowLeft size={15} /> {invoice ? "Invoice details" : "Invoices"}
      </Link>
      <Heading
        title={invoice ? "Edit draft invoice" : "New invoice"}
        subtitle="Add billing details and line items before issuing the invoice."
      />
      <form className="invoice-editor" onSubmit={save(false)} noValidate>
        <div className="editor-main">
          {error && <ErrorBox message={error} />}
          <section className="card form-card">
            <h2>Invoice details</h2>
            <div className="form-grid">
              <Field label="Search billing customers">
                <input
                  type="search"
                  value={customerSearch}
                  placeholder="Search active customers"
                  onChange={(event) => setCustomerSearch(event.target.value)}
                />
              </Field>
              <Field label="Customer" error={errors.customerId?.message}>
                <select {...form.register("customerId")}>
                  <option value="">Choose a customer</option>
                  {options.map((customer) => (
                    <option
                      key={customer.id}
                      value={customer.id}
                      disabled={Boolean(customer.archivedAt)}
                    >
                      {customer.companyName}
                      {customer.archivedAt ? " (archived)" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Issue date" error={errors.issueDate?.message}>
                <input type="date" {...form.register("issueDate")} />
              </Field>
              <Field label="Due date" error={errors.dueDate?.message}>
                <input type="date" {...form.register("dueDate")} />
              </Field>
            </div>
            {customerList.error && (
              <ErrorBox
                message={errorMessage(customerList.error)}
                retry={() => void customerList.refetch()}
              />
            )}
            {customerList.data && !customerList.data.items.length && (
              <p className="helper">
                No active customers match.{" "}
                <Link className="text-link" href="/customers/new">
                  Create a customer
                </Link>
              </p>
            )}
          </section>
          <section className="card form-card">
            <div className="inline-heading">
              <h2>Line items</h2>
              <button
                type="button"
                className="button secondary small"
                disabled={lines.fields.length >= 100}
                onClick={() => lines.append(newLine)}
              >
                <Plus size={15} /> Add line
              </button>
            </div>
            {errors.lines?.message && (
              <ErrorBox message={errors.lines.message} />
            )}
            {lines.fields.map((line, i) => (
              <div className="line-editor" key={line.id}>
                <Field
                  label="Description"
                  error={errors.lines?.[i]?.description?.message}
                >
                  <input
                    placeholder="Product or service"
                    {...form.register(`lines.${i}.description`)}
                  />
                </Field>
                <Field
                  label="Quantity"
                  error={errors.lines?.[i]?.quantity?.message}
                >
                  <input
                    inputMode="decimal"
                    {...form.register(`lines.${i}.quantity`)}
                  />
                </Field>
                <Field
                  label="Unit price"
                  error={errors.lines?.[i]?.unitPrice?.message}
                >
                  <input
                    inputMode="decimal"
                    placeholder="0.00"
                    {...form.register(`lines.${i}.unitPrice`)}
                  />
                </Field>
                <Field
                  label="Tax %"
                  error={errors.lines?.[i]?.taxRate?.message}
                >
                  <input
                    inputMode="decimal"
                    {...form.register(`lines.${i}.taxRate`)}
                  />
                </Field>
                <button
                  className="icon-button line-remove"
                  aria-label={"Remove line " + (i + 1)}
                  type="button"
                  disabled={lines.fields.length <= 1}
                  onClick={() => lines.remove(i)}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </section>
          <section className="card form-card">
            <Field label="Invoice notes" error={errors.notes?.message}>
              <textarea rows={3} {...form.register("notes")} />
            </Field>
          </section>
        </div>
        <section className="card form-card editor-totals">
          <h2>
            Totals preview <span className="muted">EUR</span>
          </h2>
          <dl className="amount-summary">
            <div>
              <dt>Subtotal</dt>
              <dd>{currency(preview.subtotal)}</dd>
            </div>
            <div>
              <dt>Tax</dt>
              <dd>{currency(preview.tax)}</dd>
            </div>
            <div className="grand-total">
              <dt>Total</dt>
              <dd>{currency(preview.total)}</dd>
            </div>
          </dl>
          <button
            type="submit"
            className="button secondary"
            disabled={form.formState.isSubmitting}
          >
            Save draft
          </button>
          <button
            type="button"
            className="button primary"
            disabled={form.formState.isSubmitting}
            onClick={() =>
              void form.trigger().then((valid) => {
                if (valid) {
                  setError("");
                  setIssue(true);
                } else setError("Check the invoice fields and try again.");
              })
            }
          >
            <Send size={16} /> Issue invoice
          </button>
        </section>
      </form>
      {issue && (
        <Modal
          title="Issue invoice?"
          close={() => {
            if (!form.formState.isSubmitting) setIssue(false);
          }}
        >
          <p>
            The invoice will receive a permanent number and its billing details
            will be locked.
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="button secondary"
              disabled={form.formState.isSubmitting}
              onClick={() => setIssue(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="button primary"
              disabled={form.formState.isSubmitting}
              onClick={() => void save(true)()}
            >
              Confirm issue
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function InvoiceDetail({ id }: { id: string }) {
  const { account, notify } = useWorkspace();
  const query = useData<Invoice>("/invoices/" + id);
  const client = useQueryClient();
  const router = useRouter();
  const [modal, setModal] = useState<"issue" | "cancel" | "payment">();
  const [reversal, setReversal] = useState<Payment>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (query.error)
    return (
      <ErrorBox
        message={errorMessage(query.error)}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <Skeleton />;
  const invoice = query.data;
  async function transact(action: "issue" | "cancel" | "duplicate") {
    setBusy(true);
    setError("");
    try {
      const result = await api<Invoice>(
        "/invoices/" + id + "/" + action,
        account.organizationId,
        requestBody(
          "POST",
          action === "cancel" ? reasonSchema.parse({ reason }) : undefined,
        ),
      );
      await client.invalidateQueries({ queryKey: [account.organizationId] });
      setModal(undefined);
      notify(
        action === "issue"
          ? "Invoice issued"
          : action === "cancel"
            ? "Invoice cancelled"
            : "Invoice duplicated",
      );
      if (action === "duplicate")
        router.push("/invoices/" + result.id + "/edit");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    setError("");
    try {
      const response = await apiResponse(
        "/invoices/" + id + "/pdf",
        account.organizationId,
      );
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = invoice.number + ".pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }
  function start(action: typeof modal) {
    setError("");
    setReason("");
    setModal(action);
  }
  return (
    <>
      <Link className="back-link" href="/invoices">
        <ArrowLeft size={15} /> Invoices
      </Link>
      <Heading
        title={invoice.number ?? "Draft invoice"}
        subtitle={
          invoice.customerSnapshot?.name ?? invoice.customer?.companyName
        }
      >
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={() => void transact("duplicate")}
        >
          <Copy size={16} /> Duplicate
        </button>
        {invoice.number && (
          <button
            type="button"
            className="button secondary"
            onClick={() => void download()}
          >
            <Download size={16} /> Download PDF
          </button>
        )}
        {invoice.state === "DRAFT" && (
          <>
            <Link
              className="button secondary"
              href={"/invoices/" + id + "/edit"}
            >
              <Pencil size={16} /> Edit draft
            </Link>
            <button
              type="button"
              className="button primary"
              onClick={() => start("issue")}
            >
              <Send size={16} /> Issue invoice
            </button>
          </>
        )}
        {invoice.state === "ISSUED" && invoice.paymentStatus !== "PAID" && (
          <button
            type="button"
            className="button primary"
            onClick={() => start("payment")}
          >
            <Plus size={16} /> Record payment
          </button>
        )}
      </Heading>
      {error && !modal && <ErrorBox message={error} />}
      <div className="detail-grid">
        <section className="card form-card">
          <div className="inline-heading">
            <h2>Invoice information</h2>
            <InvoiceStatus invoice={invoice} />
          </div>
          <dl className="definition-list">
            <div>
              <dt>Customer</dt>
              <dd>
                <Link
                  className="text-link"
                  href={"/customers/" + invoice.customerId}
                >
                  {invoice.customerSnapshot?.name ??
                    invoice.customer?.companyName}
                </Link>
              </dd>
            </div>
            <div>
              <dt>Issue date</dt>
              <dd>{formatDate(invoice.issueDate)}</dd>
            </div>
            <div>
              <dt>Due date</dt>
              <dd>{formatDate(invoice.dueDate)}</dd>
            </div>
            {invoice.notes && (
              <div>
                <dt>Notes</dt>
                <dd>{invoice.notes}</dd>
              </div>
            )}
            {invoice.cancellationReason && (
              <div>
                <dt>Cancellation reason</dt>
                <dd>{invoice.cancellationReason}</dd>
              </div>
            )}
          </dl>
          {invoice.state === "ISSUED" && invoice.amountPaid === "0.00" && (
            <button
              type="button"
              className="button secondary danger-text small"
              onClick={() => start("cancel")}
            >
              Cancel invoice
            </button>
          )}
        </section>
        <section className="card form-card">
          <h2>Balance</h2>
          <dl className="amount-summary">
            <div>
              <dt>Subtotal</dt>
              <dd>{currency(invoice.subtotal)}</dd>
            </div>
            <div>
              <dt>Tax</dt>
              <dd>{currency(invoice.tax)}</dd>
            </div>
            <div>
              <dt>Total invoice</dt>
              <dd>{currency(invoice.total)}</dd>
            </div>
            <div>
              <dt>Payments received</dt>
              <dd>{currency(invoice.amountPaid)}</dd>
            </div>
            <div className="grand-total">
              <dt>Outstanding</dt>
              <dd>{currency(invoice.outstanding)}</dd>
            </div>
          </dl>
        </section>
      </div>
      <section className="card table-card">
        <div className="card-head">
          <h2>Line items</h2>
        </div>
        {!invoice.lines?.length ? (
          <Empty title="No line items" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Quantity</th>
                  <th>Unit price</th>
                  <th>Tax</th>
                  <th className="align-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="wrapped">{line.description}</td>
                    <td>{line.quantity}</td>
                    <td>{currency(line.unitPrice)}</td>
                    <td>{line.taxRate}%</td>
                    <td className="align-right numeric">
                      {currency(line.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card table-card separated">
        <div className="card-head">
          <h2>Payment history</h2>
        </div>
        <PaymentTable
          payments={invoice.payments ?? []}
          showInvoice={false}
          onReverse={account.role === "ADMIN" ? setReversal : undefined}
        />
      </section>
      {modal === "payment" && (
        <Modal title="Record payment" close={() => setModal(undefined)}>
          <PaymentForm invoice={invoice} done={() => setModal(undefined)} />
        </Modal>
      )}
      {reversal && (
        <Reversal payment={reversal} close={() => setReversal(undefined)} />
      )}
      {(modal === "issue" || modal === "cancel") && (
        <Modal
          title={modal === "issue" ? "Issue invoice?" : "Cancel invoice?"}
          close={() => {
            if (!busy) setModal(undefined);
          }}
        >
          <p>
            {modal === "issue"
              ? "The invoice will receive a permanent number and its billing details will be locked."
              : "Cancelling closes the invoice and preserves the record and invoice number."}
          </p>
          {modal === "cancel" && (
            <Field label="Cancellation reason">
              <textarea
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
              />
            </Field>
          )}
          {error && <ErrorBox message={error} />}
          <div className="form-actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => setModal(undefined)}
            >
              {modal === "issue" ? "Go back" : "Keep invoice"}
            </button>
            <button
              className={"button " + (modal === "issue" ? "primary" : "danger")}
              type="button"
              disabled={
                busy || (modal === "cancel" && reason.trim().length < 3)
              }
              onClick={() => void transact(modal)}
            >
              {modal === "issue" ? "Confirm issue" : "Confirm cancellation"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
