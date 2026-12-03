"use client";

import {
  ArrowRight,
  ChartNoAxesCombined,
  FileCheck2,
  LockKeyhole,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { loginSchema, registrationSchema } from "@ledgerflow/shared";
import { api, errorMessage, requestBody } from "../lib/api";
import { Brand } from "../components/shell";
import { ErrorBox, Field } from "../components/ui";

export function AuthScreen({
  registerAccount = false,
}: {
  registerAccount?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const schema = loginSchema
    .extend({
      name: registrationSchema.shape.name.optional(),
      organization: registrationSchema.shape.organization.optional(),
    })
    .superRefine((input, context) => {
      if (!registerAccount) return;
      const parsed = registrationSchema.safeParse(input);
      if (!parsed.success)
        for (const issue of parsed.error.issues)
          context.addIssue({
            code: "custom",
            path: issue.path,
            message: issue.message,
          });
    });
  const form = useForm<z.input<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", organization: "", email: "", password: "" },
    shouldUnregister: true,
  });
  const submit = form.handleSubmit(async (values) => {
    setError("");
    try {
      await api(
        registerAccount ? "/auth/register" : "/auth/login",
        undefined,
        requestBody(
          "POST",
          registerAccount
            ? values
            : { email: values.email, password: values.password },
        ),
      );
      window.sessionStorage.removeItem("ledgerflow-organization");
      router.replace("/overview");
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });
  return (
    <main className="auth-layout">
      <section className="auth-side">
        <Brand />
        <div className="auth-story">
          <span className="auth-label">
            <ChartNoAxesCombined size={16} /> RECEIVABLES WORKSPACE
          </span>
          <h1>Stay on top of every invoice.</h1>
          <p>
            See what you’ve billed, what’s been paid, and where to follow up.
          </p>
          <div className="auth-feature">
            <FileCheck2 size={20} /> Invoices, payments, and receivables in one
            place
          </div>
          <div className="auth-feature">
            <LockKeyhole size={20} /> Private workspace for your organization
          </div>
        </div>
        <span className="auth-copyright">LedgerFlow AI</span>
      </section>
      <section className="auth-main">
        <div className="auth-card">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <h2>
            {registerAccount
              ? "Create your workspace"
              : "Sign in to LedgerFlow"}
          </h2>
          <p>
            {registerAccount
              ? "Set up an organization and invite your team."
              : "Enter your details to open your workspace."}
          </p>
          {error && <ErrorBox message={error} />}
          <form className="auth-form" onSubmit={submit} noValidate>
            {registerAccount && (
              <>
                <Field
                  label="Full name"
                  error={form.formState.errors.name?.message}
                >
                  <input autoComplete="name" {...form.register("name")} />
                </Field>
                <Field
                  label="Organization name"
                  error={form.formState.errors.organization?.message}
                >
                  <input
                    autoComplete="organization"
                    {...form.register("organization")}
                  />
                </Field>
              </>
            )}
            <Field
              label="Email address"
              error={form.formState.errors.email?.message}
            >
              <input
                type="email"
                placeholder="you@company.com"
                autoComplete="email"
                {...form.register("email")}
              />
            </Field>
            <Field
              label="Password"
              error={form.formState.errors.password?.message}
            >
              <input
                type="password"
                autoComplete={
                  registerAccount ? "new-password" : "current-password"
                }
                placeholder={
                  registerAccount
                    ? "At least 12 characters"
                    : "Enter your password"
                }
                {...form.register("password")}
              />
            </Field>
            <button
              className="button primary auth-submit"
              type="submit"
              disabled={form.formState.isSubmitting}
            >
              {registerAccount ? "Create workspace" : "Sign in"}
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-alternative">
            {registerAccount
              ? "Already have an account?"
              : "New to LedgerFlow?"}{" "}
            <Link href={registerAccount ? "/login" : "/register"}>
              {registerAccount ? "Sign in" : "Create a workspace"}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
