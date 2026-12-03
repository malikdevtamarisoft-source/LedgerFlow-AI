import type {
  CustomerInput,
  InvoiceLineInput,
  paymentMethods,
  states,
  paymentStates,
  agingBuckets,
} from "@ledgerflow/shared";

export type Role = "ADMIN" | "MEMBER";
export type Account = {
  id: string;
  name: string;
  email: string;
  organizationId: string;
  role: Role;
  memberships: {
    role: Role;
    organization: { id: string; name: string; currency: string };
  }[];
};
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
};
export type Customer = CustomerInput & {
  id: string;
  archivedAt: string | null;
  updatedAt: string;
  outstanding?: string;
  overdue?: string;
};
export type Invoice = {
  id: string;
  customerId: string;
  customer?: { id?: string; companyName: string };
  number: string | null;
  state: (typeof states)[number];
  paymentStatus: (typeof paymentStates)[number] | null;
  overdue: boolean;
  issueDate: string;
  dueDate: string;
  amountPaid: string;
  subtotal: string;
  tax: string;
  total: string;
  outstanding: string;
  notes: string;
  currency: string;
  cancellationReason: string | null;
  lines?: (InvoiceLineInput & {
    id: string;
    subtotal: string;
    tax: string;
    total: string;
  })[];
  payments?: Payment[];
  customerSnapshot?: {
    name: string;
    address: string;
    email: string;
    country: string;
    taxId: string;
  } | null;
};
export type Payment = {
  id: string;
  invoiceId: string;
  amount: string;
  paymentDate: string;
  method: (typeof paymentMethods)[number];
  reference: string;
  notes: string;
  reversal?: { reason: string; createdAt: string } | null;
  actor?: { name: string };
  invoice?: { number: string; customer?: { companyName: string } };
};
export type Summary = {
  invoiced: string;
  collected: string;
  outstanding: string;
  overdue: string;
  issuedCount: number;
  overdueCount: number;
  unpaidCount: number;
  partialCount: number;
  paidCount: number;
  recentInvoices: Invoice[];
  recentPayments: Payment[];
  topCustomers: { id: string; companyName: string; outstanding: string }[];
  asOf: string;
};
export type Trend = { month: string; invoiced: string; collected: string };
export type Aging = {
  bucket: (typeof agingBuckets)[number];
  amount: string;
  count: number;
};
export type Reference = {
  type: "invoice" | "customer";
  id: string;
  label: string;
};
export type AssistantMode = "demo" | "openai" | "ollama";
export type AssistantAnswer = {
  text: string;
  references: Reference[];
  mode: AssistantMode;
};
export type Organization = {
  id: string;
  name: string;
  address: string;
  email: string;
  country: string;
  taxId: string;
  currency: string;
};
export type Member = {
  role: Role;
  createdAt: string;
  user: { id: string; name: string; email: string };
};
export type AuditEvent = {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  actor: { name: string };
  createdAt: string;
  metadata?: {
    number?: string;
    amount?: string;
    invoiceId?: string;
    role?: string;
  };
};
