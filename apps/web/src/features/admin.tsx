"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { membershipSchema, organizationSchema } from "@ledgerflow/shared";
import { useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useData, useWorkspace } from "../components/providers";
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
import { formatDate, label } from "../lib/format";
import type {
  AuditEvent,
  Member,
  Organization,
  Page,
  Role,
} from "../lib/types";

export function Settings() {
  const { account } = useWorkspace();
  const org = useData<Organization>("/organizations/current");
  const members = useData<Member[]>(
    "/organizations/current/members",
    account.role === "ADMIN",
  );
  return (
    <>
      <Heading
        title="Settings"
        subtitle="Manage organization billing details and access."
      />
      {org.error ? (
        <ErrorBox
          message={errorMessage(org.error)}
          retry={() => void org.refetch()}
        />
      ) : org.data ? (
        <OrganizationForm
          organization={org.data}
          admin={account.role === "ADMIN"}
        />
      ) : (
        <Skeleton />
      )}
      {account.role === "ADMIN" &&
        (members.error ? (
          <ErrorBox
            message={errorMessage(members.error)}
            retry={() => void members.refetch()}
          />
        ) : members.data ? (
          <Members members={members.data} />
        ) : (
          <Skeleton />
        ))}
    </>
  );
}
const organizationFields = [
  ["name", "Organization name"],
  ["email", "Billing email"],
  ["country", "Country"],
  ["taxId", "Tax ID"],
  ["address", "Billing address"],
] as const;
function OrganizationForm({
  organization,
  admin,
}: {
  organization: Organization;
  admin: boolean;
}) {
  const { account, notify } = useWorkspace();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const { name, email, address, country, taxId } = organization;
  const form = useForm<
    z.input<typeof organizationSchema>,
    unknown,
    z.output<typeof organizationSchema>
  >({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name, email, address, country, taxId },
  });
  const save = form.handleSubmit(async (input) => {
    setError("");
    try {
      await api(
        "/organizations/current",
        account.organizationId,
        requestBody("PATCH", input),
      );
      await client.invalidateQueries({ queryKey: [account.organizationId] });
      await client.invalidateQueries({ queryKey: ["session"] });
      notify("Organization settings saved");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });
  return (
    <form className="card form-card" onSubmit={save} noValidate>
      <div className="inline-heading">
        <h2>Billing profile</h2>
        <Badge tone="neutral">{organization.currency}</Badge>
      </div>
      {error && <ErrorBox message={error} />}
      <div className="form-grid">
        {organizationFields.map(([key, title]) => (
          <Field
            key={key}
            label={title}
            wide={key === "address"}
            error={form.formState.errors[key]?.message}
          >
            {key === "address" ? (
              <textarea readOnly={!admin} rows={2} {...form.register(key)} />
            ) : (
              <input
                readOnly={!admin}
                type={key === "email" ? "email" : "text"}
                {...form.register(key)}
              />
            )}
          </Field>
        ))}
      </div>
      {admin && (
        <div className="form-actions">
          <button
            className="button primary"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            Save settings
          </button>
        </div>
      )}
    </form>
  );
}

function Members({ members }: { members: Member[] }) {
  const { account, notify } = useWorkspace();
  const client = useQueryClient();
  const [add, setAdd] = useState(false);
  const [target, setTarget] = useState<{ member: Member; role?: Role }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const form = useForm<z.input<typeof membershipSchema>>({
    resolver: zodResolver(membershipSchema),
    defaultValues: { email: "", role: "MEMBER" },
  });
  async function refresh() {
    await client.invalidateQueries({ queryKey: [account.organizationId] });
    await client.invalidateQueries({ queryKey: ["session"] });
  }
  const create = form.handleSubmit(async (input) => {
    setError("");
    try {
      await api(
        "/organizations/current/members",
        account.organizationId,
        requestBody("POST", input),
      );
      await refresh();
      setAdd(false);
      notify("Member added");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });
  async function change() {
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/organizations/current/members/" + target.member.user.id,
        account.organizationId,
        target.role
          ? requestBody("PATCH", { role: target.role })
          : requestBody("DELETE"),
      );
      await refresh();
      setTarget(undefined);
      notify(target.role ? "Member role updated" : "Member removed");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card table-card separated">
      <div className="card-head">
        <div>
          <h2>Organization members</h2>
          <p>Manage access for registered users</p>
        </div>
        <button
          type="button"
          className="button secondary small"
          onClick={() => {
            setError("");
            form.reset();
            setAdd(true);
          }}
        >
          <UserPlus size={16} /> Add member
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Joined</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.user.id}>
                <td>{member.user.name}</td>
                <td>{member.user.email}</td>
                <td>
                  <select
                    aria-label={"Role for " + member.user.name}
                    value={member.role}
                    onChange={(event) => {
                      setError("");
                      setTarget({
                        member,
                        role:
                          event.target.value === "ADMIN" ? "ADMIN" : "MEMBER",
                      });
                    }}
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="MEMBER">Member</option>
                  </select>
                </td>
                <td>{formatDate(member.createdAt)}</td>
                <td>
                  <button
                    type="button"
                    className="button secondary small danger-text"
                    onClick={() => {
                      setError("");
                      setTarget({ member });
                    }}
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {add && (
        <Modal
          title="Add organization member"
          close={() => {
            if (!form.formState.isSubmitting) setAdd(false);
          }}
        >
          <form onSubmit={create} noValidate>
            <p>Enter the email address they used to register for LedgerFlow.</p>
            {error && <ErrorBox message={error} />}
            <div className="form-grid">
              <Field
                label="Email address"
                error={form.formState.errors.email?.message}
              >
                <input type="email" {...form.register("email")} />
              </Field>
              <Field label="Role" error={form.formState.errors.role?.message}>
                <select {...form.register("role")}>
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Admin</option>
                </select>
              </Field>
            </div>
            <div className="form-actions">
              <button
                className="button primary"
                type="submit"
                disabled={form.formState.isSubmitting}
              >
                Add member
              </button>
            </div>
          </form>
        </Modal>
      )}
      {target && (
        <Modal
          title={target.role ? "Change member role?" : "Remove member?"}
          close={() => {
            if (!busy) setTarget(undefined);
          }}
        >
          <p>
            {target.role
              ? target.member.user.name +
                " will have the " +
                label(target.role) +
                " role."
              : target.member.user.name +
                " will lose access to this organization."}
          </p>
          {error && <ErrorBox message={error} />}
          <div className="form-actions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setTarget(undefined)}
            >
              Cancel
            </button>
            <button
              className={"button " + (target.role ? "primary" : "danger")}
              disabled={busy}
              onClick={() => void change()}
            >
              {target.role ? "Change role" : "Remove member"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

export function Audit() {
  const { account } = useWorkspace();
  const [page, setPage] = useState(1);
  const result = useData<Page<AuditEvent>>(
    queryPath("/audit-events", { page }),
    account.role === "ADMIN",
  );
  return (
    <>
      <Heading
        title="Audit Log"
        subtitle="Review activity and financial changes in this organization."
      />
      {account.role !== "ADMIN" ? (
        <ErrorBox message="Administrator access is required." />
      ) : (
        <section className="card table-card">
          {result.error ? (
            <ErrorBox
              message={errorMessage(result.error)}
              retry={() => void result.refetch()}
            />
          ) : !result.data ? (
            <Skeleton />
          ) : (
            <>
              {!result.data.items.length ? (
                <Empty title="No audit activity yet" />
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>When (UTC)</th>
                        <th>Action</th>
                        <th>Actor</th>
                        <th>Record</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.data.items.map((event) => (
                        <tr key={event.id}>
                          <td>
                            {formatDate(event.createdAt)}{" "}
                            <small>{event.createdAt.slice(11, 16)}</small>
                          </td>
                          <td>
                            <Badge tone="neutral">{label(event.action)}</Badge>
                          </td>
                          <td>{event.actor.name}</td>
                          <td>
                            {event.resourceType === "Invoice" ? (
                              <Link
                                className="table-link"
                                href={"/invoices/" + event.resourceId}
                              >
                                {event.metadata?.number ?? "View invoice"}
                              </Link>
                            ) : event.resourceType === "Customer" ? (
                              <Link
                                className="table-link"
                                href={"/customers/" + event.resourceId}
                              >
                                View customer
                              </Link>
                            ) : event.resourceType === "Payment" &&
                              event.metadata?.invoiceId ? (
                              <Link
                                className="table-link"
                                href={"/invoices/" + event.metadata.invoiceId}
                              >
                                View payment invoice
                              </Link>
                            ) : (
                              event.resourceType
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                page={page}
                limit={result.data.limit}
                total={result.data.total}
                setPage={setPage}
              />
            </>
          )}
        </section>
      )}
    </>
  );
}
