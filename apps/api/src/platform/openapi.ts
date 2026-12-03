import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { INestApplication } from "@nestjs/common";
import type {
  OpenAPIObject,
  SchemaObject,
} from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";

const string: SchemaObject = { type: "string" };
const integer: SchemaObject = { type: "integer" };
const boolean: SchemaObject = { type: "boolean" };
const uuid: SchemaObject = { type: "string", format: "uuid" };
const date: SchemaObject = { type: "string", format: "date" };
const timestamp: SchemaObject = { type: "string", format: "date-time" };
const money: SchemaObject = {
  type: "string",
  pattern: "^\\d+\\.\\d{2}$",
  example: "120.00",
};
const role: SchemaObject = { type: "string", enum: ["ADMIN", "MEMBER"] };
const mode: SchemaObject = {
  type: "string",
  enum: ["demo", "openai", "ollama"],
};
const array = (items: SchemaObject): SchemaObject => ({ type: "array", items });
const obj = (
  properties: Record<string, SchemaObject>,
  required = Object.keys(properties),
): SchemaObject => ({ type: "object", properties, required });
const page = (item: SchemaObject) =>
  obj({ items: array(item), total: integer, page: integer, limit: integer });
const session = obj({ authenticated: boolean });
const identity = { id: uuid, name: string, email: string };
const customer = obj({
  id: uuid,
  organizationId: uuid,
  companyName: string,
  contactName: string,
  email: string,
  phone: string,
  address: string,
  country: string,
  taxId: string,
  notes: string,
  archivedAt: { ...timestamp, nullable: true },
  createdAt: timestamp,
  updatedAt: timestamp,
});
const organization = obj({
  ...identity,
  address: string,
  country: string,
  taxId: string,
  currency: { ...string, enum: ["EUR"] },
  createdAt: timestamp,
  updatedAt: timestamp,
});
const member = obj({ role, createdAt: timestamp, user: obj(identity) });
const invoice = obj({
  id: uuid,
  organizationId: uuid,
  customerId: uuid,
  number: { ...string, nullable: true },
  issueDate: date,
  dueDate: date,
  currency: { ...string, enum: ["EUR"] },
  state: { ...string, enum: ["DRAFT", "ISSUED", "CANCELLED"] },
  paymentStatus: {
    ...string,
    enum: ["UNPAID", "PARTIALLY_PAID", "PAID"],
    nullable: true,
  },
  overdue: boolean,
  subtotal: money,
  tax: money,
  total: money,
  amountPaid: money,
  outstanding: money,
  notes: string,
  cancellationReason: { ...string, nullable: true },
  createdAt: timestamp,
  updatedAt: timestamp,
});
const payment = obj(
  {
    id: uuid,
    organizationId: uuid,
    invoiceId: uuid,
    amount: money,
    paymentDate: date,
    reference: string,
    notes: string,
    method: {
      ...string,
      enum: ["BANK_TRANSFER", "CASH", "CARD", "CHEQUE", "OTHER"],
    },
    recordedBy: uuid,
    createdAt: timestamp,
    reversal: {
      ...obj({
        id: uuid,
        reason: string,
        reversedBy: uuid,
        createdAt: timestamp,
      }),
      nullable: true,
    },
  },
  [
    "id",
    "organizationId",
    "invoiceId",
    "amount",
    "paymentDate",
    "reference",
    "notes",
    "method",
    "recordedBy",
    "createdAt",
  ],
);
const summary = obj({
  invoiced: money,
  collected: money,
  outstanding: money,
  overdue: money,
  issuedCount: integer,
  overdueCount: integer,
  paidCount: integer,
  unpaidCount: integer,
  partialCount: integer,
  asOf: date,
  currency: string,
  recentInvoices: array(invoice),
  recentPayments: array(payment),
  topCustomers: array(
    obj({ id: uuid, companyName: string, outstanding: money }),
  ),
});
const error = obj(
  {
    statusCode: integer,
    message: string,
    requestId: uuid,
    details: array(obj({ field: string, message: string })),
  },
  ["statusCode", "message", "requestId"],
);
const health = obj({ status: { ...string, example: "ok" } });
const line = obj({
  id: uuid,
  position: integer,
  description: string,
  quantity: string,
  unitPrice: money,
  taxRate: money,
  subtotal: money,
  tax: money,
  total: money,
});
const snapshot = {
  ...obj({
    name: string,
    email: string,
    address: string,
    country: string,
    taxId: string,
  }),
  nullable: true,
};

const responses: Record<string, SchemaObject> = {
  "POST /auth/login": session,
  "POST /auth/register": session,
  "GET /auth/me": obj({
    ...identity,
    role,
    organizationId: uuid,
    memberships: array(
      obj({
        role,
        organization: obj({ id: uuid, name: string, currency: string }),
      }),
    ),
  }),
  "GET /customers": page(customer),
  "POST /customers": customer,
  "PATCH /customers/{id}": customer,
  "GET /customers/{id}": obj({
    ...customer.properties,
    outstanding: money,
    overdue: money,
  }),
  "POST /customers/{id}/archive": customer,
  "GET /customers/{id}/invoices": page(invoice),
  "GET /customers/{id}/payments": page(payment),
  "GET /invoices": page(invoice),
  "POST /invoices": invoice,
  "PATCH /invoices/{id}": invoice,
  "GET /invoices/{id}": obj({
    ...invoice.properties,
    lines: array(line),
    payments: array(payment),
    customerSnapshot: snapshot,
    organizationSnapshot: snapshot,
  }),
  "POST /invoices/{id}/issue": invoice,
  "POST /invoices/{id}/cancel": invoice,
  "POST /invoices/{id}/duplicate": invoice,
  "GET /invoices/{id}/pdf": { type: "string", format: "binary" },
  "POST /invoices/{id}/payments": payment,
  "GET /payments": page(payment),
  "POST /payments/{id}/reverse": payment,
  "GET /dashboard/summary": summary,
  "GET /dashboard/trends": array(
    obj({ month: string, invoiced: money, collected: money }),
  ),
  "GET /dashboard/receivables-aging": array(
    obj({ bucket: string, amount: money, count: integer }),
  ),
  "GET /ai/mode": obj({ mode }),
  "POST /ai/chat": obj({
    mode,
    text: string,
    references: array(obj({ id: uuid, label: string, type: string })),
  }),
  "GET /audit-events": page(
    obj({
      id: uuid,
      organizationId: uuid,
      actorId: uuid,
      action: string,
      resourceType: string,
      resourceId: uuid,
      createdAt: timestamp,
      actor: obj({ name: string }),
      metadata: { type: "object", nullable: true },
    }),
  ),
  "GET /organizations/current": organization,
  "PATCH /organizations/current": organization,
  "GET /organizations/current/members": array(member),
  "POST /organizations/current/members": obj({
    organizationId: uuid,
    userId: uuid,
    role,
    createdAt: timestamp,
  }),
  "PATCH /organizations/current/members/{id}": obj({ role }),
  "GET /health/live": health,
  "GET /health/ready": health,
};
const queries: Record<string, Record<string, SchemaObject>> = {
  "/customers": {
    search: string,
    status: { ...string, enum: ["ACTIVE", "ARCHIVED", "ALL"] },
  },
  "/customers/{id}/invoices": {},
  "/customers/{id}/payments": {},
  "/invoices": {
    search: string,
    status: { ...string, enum: ["DRAFT", "ISSUED", "CANCELLED"] },
    paymentStatus: { ...string, enum: ["UNPAID", "PARTIALLY_PAID", "PAID"] },
    overdue: { ...string, enum: ["true", "false"] },
    from: date,
    to: date,
    customerId: uuid,
  },
  "/payments": {
    search: string,
    method: payment.properties?.method as SchemaObject,
    status: { ...string, enum: ["EFFECTIVE", "REVERSED"] },
  },
  "/audit-events": {},
};
const publicPaths = new Set([
  "/auth/register",
  "/auth/login",
  "/health/live",
  "/health/ready",
]);

export function apiDocument(app: INestApplication): OpenAPIObject {
  const base = new DocumentBuilder()
    .setTitle("LedgerFlow AI API")
    .setDescription(
      "Organization-scoped invoices and receivables. Browser clients use the session cookie.",
    )
    .setVersion("1.0")
    .addCookieAuth(
      "ledgerflow_session",
      { type: "apiKey" },
      "ledgerflow_session",
    )
    .build();
  const document = SwaggerModule.createDocument(app, base);
  for (const [url, path] of Object.entries(document.paths)) {
    const route = url.replace(/^\/api\/v1/, "");
    for (const verb of ["get", "post", "patch", "delete"] as const) {
      const operation = path[verb];
      if (!operation) continue;
      operation.parameters ??= [];
      if (!publicPaths.has(route)) {
        operation.security = [{ ledgerflow_session: [] }];
        operation.parameters.push({
          in: "header",
          name: "X-Organization-Id",
          required: false,
          schema: uuid,
          description:
            "Current organization membership. Defaults to the first available organization.",
        });
      }
      if (verb !== "get")
        operation.parameters.push({
          in: "header",
          name: "X-LedgerFlow-Request",
          required: true,
          schema: { ...string, enum: ["1"] },
        });
      if (
        route.includes("{id}") &&
        !operation.parameters.some(
          (p) => "name" in p && p.in === "path" && p.name === "id",
        )
      ) {
        operation.parameters.push({
          in: "path",
          name: "id",
          required: true,
          schema: uuid,
        });
      }
      if (verb === "get" && queries[route]) {
        const query = {
          page: { ...integer, default: 1, minimum: 1 },
          limit: { ...integer, default: 20, minimum: 1, maximum: 100 },
          ...queries[route],
        };
        for (const [name, schema] of Object.entries(query))
          operation.parameters.push({
            in: "query",
            name,
            required: false,
            schema,
          });
      }
      const schema = responses[verb.toUpperCase() + " " + route];
      if (schema) {
        for (const status of Object.keys(operation.responses)) {
          if (!status.startsWith("2")) continue;
          operation.responses[status] = {
            description: "Success",
            content: {
              [route.endsWith("/pdf") ? "application/pdf" : "application/json"]:
                { schema },
            },
          };
        }
        if (route === "/invoices/{id}/payments")
          operation.responses["200"] = {
            description: "Idempotent replay",
            content: { "application/json": { schema } },
          };
      }
      operation.responses.default = {
        description: "Error",
        content: { "application/json": { schema: error } },
      };
    }
  }
  return document;
}
