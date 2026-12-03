"use client";

import { useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { customerSchema, type CustomerInput } from "@ledgerflow/shared";
import { Archive, ArrowLeft, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useData, useWorkspace } from "../components/providers";
import { InvoiceTable, PaymentTable, SearchBox } from "../components/records";
import {
  Badge,
  Empty,
  ErrorBox,
  Field,
  Heading,
  Modal,
  Pagination,
  Skeleton,
} from "../components/ui";
import { api, errorMessage, queryPath, requestBody } from "../lib/api";
import { currency, initial } from "../lib/format";
import type { Customer, Invoice, Page, Payment } from "../lib/types";

export function Customers() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ACTIVE");
  const [page, setPage] = useState(1);
  const query = useData<Page<Customer>>(
    queryPath("/customers", { search: useDeferredValue(search), status, page }),
  );
  return (
    <>
      <Heading
        title="Customers"
        subtitle="Manage billing contacts and see what each customer owes."
      >
        <Link className="button primary" href="/customers/new">
          <Plus size={17} /> New customer
        </Link>
      </Heading>
      <section className="card table-card">
        <div className="filter-bar">
          <SearchBox
            value={search}
            setValue={(value) => {
              setSearch(value);
              setPage(1);
            }}
            title="Search customers"
          />
          <select
            aria-label="Customer status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
            <option value="ALL">All statuses</option>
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
            {query.data.items.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Contact</th>
                      <th>Email</th>
                      <th>Country</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {query.data.items.map((customer) => (
                      <tr key={customer.id}>
                        <td>
                          <div className="company-cell">
                            <span className="small-avatar">
                              {initial(customer.companyName)}
                            </span>
                            <Link
                              className="table-link"
                              href={"/customers/" + customer.id}
                            >
                              {customer.companyName}
                            </Link>
                          </div>
                        </td>
                        <td>{customer.contactName || "—"}</td>
                        <td>{customer.email || "—"}</td>
                        <td>{customer.country || "—"}</td>
                        <td>
                          <Badge
                            tone={customer.archivedAt ? "neutral" : "green"}
                          >
                            {customer.archivedAt ? "Archived" : "Active"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="No customers found"
                text="Add a customer or adjust your filters."
              />
            )}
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

export function CustomerEditor({ id }: { id?: string }) {
  const query = useData<Customer>("/customers/" + id, Boolean(id));
  if (!id) return <CustomerForm />;
  if (query.error)
    return (
      <ErrorBox
        message={errorMessage(query.error)}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <Skeleton />;
  return <CustomerForm customer={query.data} />;
}

const emptyCustomer: CustomerInput = {
  companyName: "",
  contactName: "",
  email: "",
  phone: "",
  address: "",
  country: "",
  taxId: "",
  notes: "",
};
const fields = [
  ["companyName", "Company name"],
  ["contactName", "Contact name"],
  ["email", "Email address"],
  ["phone", "Phone"],
  ["country", "Country"],
  ["taxId", "Tax ID"],
  ["address", "Billing address"],
  ["notes", "Notes"],
] as const;
function CustomerForm({ customer }: { customer?: Customer }) {
  const { account, notify } = useWorkspace();
  const client = useQueryClient();
  const router = useRouter();
  const [error, setError] = useState("");
  const defaultValues = { ...emptyCustomer };
  if (customer) for (const [key] of fields) defaultValues[key] = customer[key];
  const form = useForm<z.input<typeof customerSchema>, unknown, CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues,
  });
  const submit = form.handleSubmit(async (input) => {
    setError("");
    try {
      const saved = await api<Customer>(
        customer ? "/customers/" + customer.id : "/customers",
        account.organizationId,
        requestBody(customer ? "PATCH" : "POST", input),
      );
      await client.invalidateQueries({ queryKey: [account.organizationId] });
      notify(customer ? "Customer updated" : "Customer created");
      router.push("/customers/" + saved.id);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });
  return (
    <>
      <Link
        className="back-link"
        href={customer ? "/customers/" + customer.id : "/customers"}
      >
        <ArrowLeft size={15} /> {customer ? customer.companyName : "Customers"}
      </Link>
      <Heading
        title={customer ? "Edit customer" : "New customer"}
        subtitle="Enter the billing information used on future invoices."
      />
      <form className="card form-card" noValidate onSubmit={submit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          {fields.map(([key, name]) => (
            <Field
              key={key}
              label={name}
              wide={key === "address" || key === "notes"}
              error={form.formState.errors[key]?.message}
            >
              {key === "address" || key === "notes" ? (
                <textarea
                  rows={key === "notes" ? 3 : 2}
                  {...form.register(key)}
                />
              ) : (
                <input
                  type={
                    key === "email" ? "email" : key === "phone" ? "tel" : "text"
                  }
                  {...form.register(key)}
                />
              )}
            </Field>
          ))}
        </div>
        <div className="form-actions">
          <Link
            className="button secondary"
            href={customer ? "/customers/" + customer.id : "/customers"}
          >
            Cancel
          </Link>
          <button
            className="button primary"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            {customer ? "Save changes" : "Create customer"}
          </button>
        </div>
      </form>
    </>
  );
}

export function CustomerDetail({ id }: { id: string }) {
  const { account, notify } = useWorkspace();
  const client = useQueryClient();
  const [archive, setArchive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"invoices" | "payments">("invoices");
  const [page, setPage] = useState(1);
  const query = useData<Customer>("/customers/" + id);
  const invoices = useData<Page<Invoice>>(
    queryPath("/customers/" + id + "/invoices", { page }),
    tab === "invoices",
  );
  const payments = useData<Page<Payment>>(
    queryPath("/customers/" + id + "/payments", { page }),
    tab === "payments",
  );
  const history = tab === "invoices" ? invoices : payments;
  if (query.error)
    return (
      <ErrorBox
        message={errorMessage(query.error)}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <Skeleton />;
  const customer = query.data;
  async function confirmArchive() {
    setSaving(true);
    setError("");
    try {
      await api(
        "/customers/" + id + "/archive",
        account.organizationId,
        requestBody("POST"),
      );
      await client.invalidateQueries({ queryKey: [account.organizationId] });
      setArchive(false);
      notify("Customer archived");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <Link className="back-link" href="/customers">
        <ArrowLeft size={15} /> Customers
      </Link>
      <Heading
        title={customer.companyName}
        subtitle={
          customer.archivedAt
            ? "Archived customer"
            : "Customer profile and balance"
        }
      >
        {!customer.archivedAt && (
          <button
            className="button secondary"
            type="button"
            onClick={() => {
              setError("");
              setArchive(true);
            }}
          >
            <Archive size={16} /> Archive
          </button>
        )}
        <Link className="button primary" href={"/customers/" + id + "/edit"}>
          <Pencil size={16} /> Edit customer
        </Link>
      </Heading>
      <div className="detail-grid">
        <section className="card form-card">
          <h2>Billing information</h2>
          <dl className="definition-list">
            {fields
              .filter(([key]) => key !== "companyName")
              .map(([key, name]) => (
                <div key={key}>
                  <dt>{name}</dt>
                  <dd>{customer[key] || "—"}</dd>
                </div>
              ))}
          </dl>
        </section>
        <section className="card form-card">
          <h2>Receivables</h2>
          <dl className="definition-list">
            <div>
              <dt>Outstanding balance</dt>
              <dd className="large-number">
                {currency(customer.outstanding ?? "0")}
              </dd>
            </div>
            <div>
              <dt>Overdue balance</dt>
              <dd className="large-number warn-text">
                {currency(customer.overdue ?? "0")}
              </dd>
            </div>
          </dl>
          {!customer.archivedAt && (
            <Link
              className="button secondary"
              href={"/invoices/new?customer=" + id}
            >
              <Plus size={16} /> New invoice
            </Link>
          )}
        </section>
      </div>
      <section className="card table-card">
        <div className="tabs" aria-label="Customer history">
          {(["invoices", "payments"] as const).map((item) => (
            <button
              type="button"
              aria-pressed={item === tab}
              key={item}
              onClick={() => {
                setTab(item);
                setPage(1);
              }}
            >
              {item === "invoices" ? "Invoices" : "Payments"}
            </button>
          ))}
        </div>
        {history.error ? (
          <ErrorBox
            message={errorMessage(history.error)}
            retry={() => void history.refetch()}
          />
        ) : !history.data ? (
          <Skeleton />
        ) : (
          <>
            {tab === "invoices" ? (
              <InvoiceTable
                invoices={invoices.data?.items ?? []}
                showCustomer={false}
              />
            ) : (
              <PaymentTable payments={payments.data?.items ?? []} />
            )}
            <Pagination
              page={page}
              limit={history.data.limit}
              total={history.data.total}
              setPage={setPage}
            />
          </>
        )}
      </section>
      {archive && (
        <Modal
          title="Archive customer?"
          close={() => {
            if (!saving) setArchive(false);
          }}
        >
          <p>
            Existing invoices and payments will stay in your records. Archived
            customers cannot receive new invoices.
          </p>
          {error && <ErrorBox message={error} />}
          <div className="form-actions">
            <button
              className="button secondary"
              disabled={saving}
              onClick={() => setArchive(false)}
            >
              Cancel
            </button>
            <button
              className="button danger"
              disabled={saving}
              onClick={() => void confirmArchive()}
            >
              Archive customer
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
