"use client";

import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileText,
  X,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Invoice } from "../lib/types";
import { label } from "../lib/format";

export function Heading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}

export function ErrorBox({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div className="error-box" role="alert">
      <AlertCircle size={17} />
      <span>{message}</span>
      {retry && (
        <button
          type="button"
          className="button secondary small"
          onClick={retry}
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function Skeleton() {
  return (
    <div className="loading-panel" role="status" aria-label="Loading">
      <div />
      <div />
      <div />
    </div>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="empty">
      <FileText size={23} />
      <strong>{title}</strong>
      {text && <p>{text}</p>}
    </div>
  );
}

export function Badge({
  tone,
  children,
}: {
  tone: "green" | "red" | "amber" | "blue" | "neutral";
  children: ReactNode;
}) {
  return (
    <span className={"badge " + tone}>
      <span aria-hidden="true" />
      {children}
    </span>
  );
}

export function InvoiceStatus({ invoice }: { invoice: Invoice }) {
  const tone =
    invoice.paymentStatus === "PAID"
      ? "green"
      : invoice.paymentStatus === "PARTIALLY_PAID"
        ? "amber"
        : invoice.state === "ISSUED"
          ? "blue"
          : "neutral";
  return (
    <div className="badges">
      <Badge tone={tone}>{label(invoice.paymentStatus ?? invoice.state)}</Badge>
      {invoice.overdue && <Badge tone="red">Overdue</Badge>}
    </div>
  );
}

export function Pagination({
  page,
  limit,
  total,
  setPage,
}: {
  page: number;
  limit: number;
  total: number;
  setPage: (page: number) => void;
}) {
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  return (
    <div className="pagination">
      <span>
        {start}–{Math.min(page * limit, total)} of {total}
      </span>
      <div>
        <button
          className="icon-button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <button
          className="icon-button"
          aria-label="Next page"
          disabled={page * limit >= total}
          onClick={() => setPage(page + 1)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export function Field({
  label: title,
  error,
  children,
  wide,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={"field" + (wide ? " wide" : "")}>
      <span>{title}</span>
      {children}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="dialog"
      ref={dialog}
      aria-labelledby="modal-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="dialog-heading">
        <h2 id="modal-title">{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close dialog"
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
