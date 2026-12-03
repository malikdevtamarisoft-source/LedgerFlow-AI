"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  paymentMethods,
  paymentSchema,
  reasonSchema,
  today,
  type PaymentInput,
} from "@ledgerflow/shared";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useData, useWorkspace } from "../components/providers";
import { PaymentTable, SearchBox } from "../components/records";
import {
  ErrorBox,
  Field,
  Heading,
  Modal,
  Pagination,
  Skeleton,
} from "../components/ui";
import { api, errorMessage, queryPath, requestBody } from "../lib/api";
import { currency, label } from "../lib/format";
import type { Invoice, Page, Payment } from "../lib/types";

export function Payments() {
  const { account } = useWorkspace();
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [reversal, setReversal] = useState<Payment>();
  const query = useData<Page<Payment>>(
    queryPath("/payments", {
      page,
      search: useDeferredValue(search),
      method,
      status,
    }),
  );
  return (
    <>
      <Heading
        title="Payments"
        subtitle="Review payment records and reversals across your organization."
      >
        <Link className="button secondary" href="/invoices">
          Find an invoice <ArrowUpRight size={16} />
        </Link>
      </Heading>
      <section className="card table-card">
        <div className="filter-bar">
          <SearchBox
            title="Search payments"
            value={search}
            setValue={(value) => {
              setSearch(value);
              setPage(1);
            }}
          />
          <select
            aria-label="Payment method"
            value={method}
            onChange={(event) => {
              setMethod(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All methods</option>
            {paymentMethods.map((item) => (
              <option value={item} key={item}>
                {label(item)}
              </option>
            ))}
          </select>
          <select
            aria-label="Payment record status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="EFFECTIVE">Recorded</option>
            <option value="REVERSED">Reversed</option>
          </select>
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
            <PaymentTable
              payments={query.data.items}
              onReverse={account.role === "ADMIN" ? setReversal : undefined}
            />
            <Pagination
              page={page}
              limit={query.data.limit}
              total={query.data.total}
              setPage={setPage}
            />
          </>
        )}
      </section>
      {reversal && (
        <Reversal payment={reversal} close={() => setReversal(undefined)} />
      )}
    </>
  );
}

export function PaymentForm({
  invoice,
  done,
}: {
  invoice: Invoice;
  done: () => void;
}) {
  const { account, notify } = useWorkspace();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const request = useRef<{ body: string; key: string } | null>(null);
  const form = useForm<z.input<typeof paymentSchema>, unknown, PaymentInput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      amount: "",
      paymentDate: today(),
      method: "BANK_TRANSFER",
      reference: "",
      notes: "",
    },
  });
  const submit = form.handleSubmit(async (input) => {
    setError("");
    try {
      const body = JSON.stringify(input);
      if (request.current?.body !== body)
        request.current = { body, key: crypto.randomUUID() };
      await api(
        "/invoices/" + invoice.id + "/payments",
        account.organizationId,
        requestBody("POST", input, { "Idempotency-Key": request.current.key }),
      );
      await client.invalidateQueries({ queryKey: [account.organizationId] });
      notify("Payment recorded");
      done();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });
  return (
    <form noValidate onSubmit={submit}>
      <p>
        Outstanding balance <strong>{currency(invoice.outstanding)}</strong>
      </p>
      {error && <ErrorBox message={error} />}
      <div className="form-grid">
        <Field
          label="Amount (EUR)"
          error={form.formState.errors.amount?.message}
        >
          <input
            inputMode="decimal"
            placeholder="0.00"
            {...form.register("amount")}
          />
        </Field>
        <Field
          label="Payment date"
          error={form.formState.errors.paymentDate?.message}
        >
          <input type="date" max={today()} {...form.register("paymentDate")} />
        </Field>
        <Field label="Method" error={form.formState.errors.method?.message}>
          <select {...form.register("method")}>
            {paymentMethods.map((item) => (
              <option key={item} value={item}>
                {label(item)}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Reference"
          error={form.formState.errors.reference?.message}
        >
          <input {...form.register("reference")} />
        </Field>
        <Field label="Notes" wide error={form.formState.errors.notes?.message}>
          <textarea rows={2} {...form.register("notes")} />
        </Field>
      </div>
      <div className="form-actions">
        <button
          className="button secondary"
          type="button"
          onClick={done}
          disabled={form.formState.isSubmitting}
        >
          Cancel
        </button>
        <button
          className="button primary"
          type="submit"
          disabled={form.formState.isSubmitting}
        >
          Save payment
        </button>
      </div>
    </form>
  );
}

export function Reversal({
  payment,
  close,
}: {
  payment: Payment;
  close: () => void;
}) {
  const { account, notify } = useWorkspace();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const form = useForm<z.input<typeof reasonSchema>>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: "" },
  });
  const submit = form.handleSubmit(async (input) => {
    setError("");
    try {
      await api(
        "/payments/" + payment.id + "/reverse",
        account.organizationId,
        requestBody("POST", input),
      );
      await client.invalidateQueries({ queryKey: [account.organizationId] });
      notify("Payment reversed");
      close();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });
  return (
    <Modal
      title="Reverse payment?"
      close={() => {
        if (!form.formState.isSubmitting) close();
      }}
    >
      <form noValidate onSubmit={submit}>
        <p>
          Reversing {currency(payment.amount)} restores that amount to the
          invoice’s outstanding balance.
        </p>
        {error && <ErrorBox message={error} />}
        <Field
          label="Reversal reason"
          error={form.formState.errors.reason?.message}
        >
          <textarea rows={3} {...form.register("reason")} />
        </Field>
        <div className="form-actions">
          <button
            className="button secondary"
            type="button"
            onClick={close}
            disabled={form.formState.isSubmitting}
          >
            Cancel
          </button>
          <button
            className="button danger"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            Reverse payment
          </button>
        </div>
      </form>
    </Modal>
  );
}
