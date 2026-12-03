import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { dateOffset, today } from "@ledgerflow/shared";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import request from "supertest";
import { createApplication } from "../src/platform/application";
import { Database } from "../src/platform/database";

const prefix = "/api/v1";
const password = "integration-test-password-1";
const csrf = { "X-LedgerFlow-Request": "1" };
const now = today();
type Login = { cookie: string; email: string; orgId: string };
type Draft = {
  id: string;
  state: string;
  total: string;
  number: string;
  outstanding: string;
};
type Client = ReturnType<typeof request>;

let app: INestApplication;
let http: Client;
let db: Database;
const organizations = new Set<string>();
const emails = new Set<string>();

beforeAll(async () => {
  if (
    !process.env.DATABASE_URL ||
    !new URL(process.env.DATABASE_URL).pathname.endsWith("_test")
  )
    throw new Error("Use pnpm test:integration.");
  app = await createApplication(true);
  await app.listen(0, "127.0.0.1");
  http = request(app.getHttpServer());
  db = app.get(Database);
});
afterAll(async () => {
  if (!app) return;
  try {
    const organizationId = { in: [...organizations] };
    const users = { email: { in: [...emails] } };
    await db.$transaction([
      db.auditEvent.deleteMany({ where: { organizationId } }),
      db.paymentReversal.deleteMany({ where: { organizationId } }),
      db.payment.deleteMany({ where: { organizationId } }),
      db.invoiceLine.deleteMany({ where: { organizationId } }),
      db.invoice.deleteMany({ where: { organizationId } }),
      db.invoiceSequence.deleteMany({ where: { organizationId } }),
      db.customer.deleteMany({ where: { organizationId } }),
      db.membership.deleteMany({ where: { organizationId } }),
      db.organization.deleteMany({ where: { id: organizationId } }),
      db.user.deleteMany({ where: { ...users, memberships: { none: {} } } }),
    ]);
  } finally {
    await app.close();
  }
});

async function register(
  organization = "Integration Workspace",
): Promise<Login> {
  const email = randomUUID() + "@integration.example";
  emails.add(email);
  const res = await http
    .post(prefix + "/auth/register")
    .set(csrf)
    .send({ email, password, name: "Integration User", organization })
    .expect(201);
  const cookie = (res.headers["set-cookie"] as unknown as string[])[0].split(
    ";",
  )[0];
  const me = await http
    .get(prefix + "/auth/me")
    .set("Cookie", cookie)
    .expect(200);
  const orgId = me.body.organizationId as string;
  organizations.add(orgId);
  return { cookie, email, orgId };
}
function get(auth: Login, path: string) {
  return http
    .get(prefix + path)
    .set("Cookie", auth.cookie)
    .set("X-Organization-Id", auth.orgId);
}
function mutation(
  auth: Login,
  path: string,
  method: "post" | "patch" | "delete" = "post",
) {
  return http[method](prefix + path)
    .set("Cookie", auth.cookie)
    .set("X-Organization-Id", auth.orgId)
    .set(csrf);
}
async function customer(actor: Login, companyName = "Test Client") {
  const result = await mutation(actor, "/customers")
    .send({
      companyName,
      email: "billing@test.example",
      address: "25 Test Lane",
    })
    .expect(201);
  return result.body.id as string;
}
function draftBody(customerId: string, dueDate = now) {
  return {
    customerId,
    issueDate: dateOffset(now, -45),
    dueDate,
    lines: [
      {
        description: "Test consulting",
        quantity: "2",
        unitPrice: "50.00",
        taxRate: "20",
      },
    ],
    notes: "Payment on receipt",
  };
}
async function draft(actor: Login, customerId: string, dueDate = now) {
  return (
    await mutation(actor, "/invoices")
      .send(draftBody(customerId, dueDate))
      .expect(201)
  ).body as Draft;
}
async function issue(actor: Login, id: string) {
  return (await mutation(actor, "/invoices/" + id + "/issue").expect(201))
    .body as Draft;
}
function pay(actor: Login, id: string, amount: string, key = randomUUID()) {
  return mutation(actor, "/invoices/" + id + "/payments")
    .set("Idempotency-Key", key)
    .send({ method: "BANK_TRANSFER", amount, paymentDate: now });
}

test("BR-SEC-001 authenticates, checks CSRF, and revokes a logged-out session", async () => {
  await http.get(prefix + "/auth/me").expect(401);
  await http
    .post(prefix + "/auth/login")
    .send({ email: "unknown@example.com", password })
    .expect(403);
  const user = await register();
  const signedIn = await http
    .post(prefix + "/auth/login")
    .set(csrf)
    .send({ email: user.email, password })
    .expect(200);
  expect(signedIn.body).toEqual({ authenticated: true });
  const cookieHeader = (
    signedIn.headers["set-cookie"] as unknown as string[]
  )[0];
  expect(cookieHeader).toMatch(/HttpOnly/);
  expect(cookieHeader).toMatch(/SameSite=Lax/);
  const token = cookieHeader.split(";")[0];
  const me = await http
    .get(prefix + "/auth/me")
    .set("Cookie", token)
    .expect(200);
  expect(me.body.passwordHash).toBeUndefined();
  const audit = await get(user, "/audit-events").expect(200);
  expect(audit.body.items).toContainEqual(
    expect.objectContaining({
      action: "MEMBER_ADDED",
      actorId: me.body.id,
      metadata: { role: "ADMIN" },
    }),
  );
  await http
    .post(prefix + "/auth/logout")
    .set("Cookie", token)
    .set(csrf)
    .set("Sec-Fetch-Site", "cross-site")
    .expect(403);
  await http
    .post(prefix + "/auth/logout")
    .set("Cookie", token)
    .set(csrf)
    .expect(204);
  await http
    .get(prefix + "/auth/me")
    .set("Cookie", token)
    .expect(401);
});

test("BR-CUS-001 searches, updates, and archives customers without losing financial history", async () => {
  const actor = await register();
  const id = await customer(actor, "Evergreen Integration");
  const created = await draft(actor, id);
  const issued = await issue(actor, created.id);
  await pay(actor, issued.id, "10").expect(201);
  const search = await get(actor, "/customers?search=evergreen&limit=1").expect(
    200,
  );
  expect(search.body).toMatchObject({ total: 1, page: 1 });
  await mutation(actor, "/customers/" + id, "patch")
    .send({ companyName: "Evergreen Updated" })
    .expect(200);
  await mutation(actor, "/customers/" + id + "/archive").expect(201);
  expect(
    (await get(actor, "/customers?status=ARCHIVED").expect(200)).body.total,
  ).toBe(1);
  expect(
    (await get(actor, "/customers/" + id + "/invoices").expect(200)).body.total,
  ).toBe(1);
  expect(
    (await get(actor, "/customers/" + id + "/payments").expect(200)).body.total,
  ).toBe(1);
  expect(
    (await get(actor, "/customers/" + id).expect(200)).body.outstanding,
  ).toBe("110.00");
  await mutation(actor, "/invoices").send(draftBody(id)).expect(409);
});

test("BR-INV-001/002 issues once, keeps immutable snapshots, validates PDF and allocates unique numbers concurrently", async () => {
  const actor = await register();
  const customerId = await customer(actor, "Snapshot Client");
  const input = draftBody(customerId);
  await mutation(actor, "/invoices")
    .send({ ...input, lines: [] })
    .expect(400);
  await mutation(actor, "/invoices")
    .send({ ...input, lines: [{ ...input.lines[0], quantity: "bad" }] })
    .expect(400);
  const [first, second] = await Promise.all([
    draft(actor, customerId),
    draft(actor, customerId),
  ]);
  expect(first).toMatchObject({
    state: "DRAFT",
    number: null,
    total: "120.00",
  });
  await get(actor, "/invoices/" + first.id + "/pdf").expect(409);
  const issued = await Promise.all([
    issue(actor, first.id),
    issue(actor, second.id),
  ]);
  expect(new Set(issued.map((item) => item.number)).size).toBe(2);
  expect(issued.map((item) => item.number.split("-").at(-1)).sort()).toEqual([
    "000001",
    "000002",
  ]);
  await mutation(actor, "/invoices/" + first.id + "/issue").expect(409);
  await mutation(actor, "/invoices/" + first.id, "patch")
    .send(input)
    .expect(409);
  await mutation(actor, "/customers/" + customerId, "patch")
    .send({ companyName: "Updated Name" })
    .expect(200);
  const detail = await get(actor, "/invoices/" + first.id).expect(200);
  expect(detail.body.customerSnapshot.name).toBe("Snapshot Client");
  expect(detail.body.customer.companyName).toBe("Updated Name");
  const duplicate = await mutation(
    actor,
    "/invoices/" + first.id + "/duplicate",
  ).expect(201);
  expect(duplicate.body).toMatchObject({
    number: null,
    state: "DRAFT",
    total: "120.00",
  });
  const pdf = await get(actor, "/invoices/" + first.id + "/pdf")
    .expect(200)
    .expect("Content-Type", /application\/pdf/);
  expect(pdf.header["content-disposition"]).toContain(issued[0].number);
  expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  expect((pdf.body as Buffer).subarray(-10).toString()).toContain("%%EOF");
});

test("BR-PAY-001/002/003 serializes concurrent payments, replays requests and restores balance after reversal", async () => {
  const actor = await register();
  const id = (await draft(actor, await customer(actor), dateOffset(now, -5)))
    .id;
  await pay(actor, id, "10").expect(409);
  await issue(actor, id);
  const [first, second] = await Promise.all([
    pay(actor, id, "80"),
    pay(actor, id, "80"),
  ]);
  expect([first.status, second.status].sort()).toEqual([201, 409]);
  const payment = (first.status === 201 ? first : second).body;
  expect(
    (await get(actor, "/invoices/" + id + "?unused=1").expect(200)).body,
  ).toMatchObject({
    paymentStatus: "PARTIALLY_PAID",
    overdue: true,
    outstanding: "40.00",
  });
  await mutation(actor, "/invoices/" + id + "/cancel")
    .send({ reason: "Duplicate invoice" })
    .expect(409);
  await pay(actor, id, "40.01").expect(409);
  const key = randomUUID();
  const duplicates = await Promise.all([
    pay(actor, id, "40", key),
    pay(actor, id, "40.00", key),
  ]);
  expect(duplicates.map((item) => item.status).sort()).toEqual([200, 201]);
  expect(duplicates[0].body.id).toBe(duplicates[1].body.id);
  await pay(actor, id, "10", key).expect(409);
  expect((await get(actor, "/invoices/" + id).expect(200)).body).toMatchObject({
    paymentStatus: "PAID",
    outstanding: "0.00",
    overdue: false,
  });
  await mutation(actor, "/payments/" + payment.id + "/reverse")
    .send({ reason: "Duplicate bank entry" })
    .expect(200);
  await mutation(actor, "/payments/" + payment.id + "/reverse")
    .send({ reason: "Duplicate bank entry" })
    .expect(409);
  expect((await get(actor, "/invoices/" + id).expect(200)).body).toMatchObject({
    paymentStatus: "PARTIALLY_PAID",
    outstanding: "80.00",
    overdue: true,
  });
  const audits = await get(actor, "/audit-events").expect(200);
  expect(
    audits.body.items.map((item: { action: string }) => item.action),
  ).toContain("PAYMENT_REVERSED");
});

test("BR-INV-003/004 and BR-DASH-001 exclude draft and cancelled totals and classify ageing distinctly", async () => {
  const actor = await register();
  const customerId = await customer(actor);
  await draft(actor, customerId);
  const cancelled = await issue(actor, (await draft(actor, customerId)).id);
  await mutation(actor, "/invoices/" + cancelled.id + "/cancel")
    .send({ reason: "Wrong purchase order" })
    .expect(201);
  await pay(actor, cancelled.id, "1").expect(409);
  const past = await issue(
    actor,
    (await draft(actor, customerId, dateOffset(now, -35))).id,
  );
  expect(past.number).not.toBe(cancelled.number);
  await pay(actor, past.id, "20").expect(201);
  await issue(actor, (await draft(actor, customerId, dateOffset(now, 30))).id);
  const totals = await get(actor, "/dashboard/summary").expect(200);
  expect(totals.body).toMatchObject({
    invoiced: "240.00",
    collected: "20.00",
    outstanding: "220.00",
    overdue: "100.00",
    issuedCount: 2,
    overdueCount: 1,
  });
  const aging = await get(actor, "/dashboard/receivables-aging").expect(200);
  expect(aging.body).toEqual(
    expect.arrayContaining([
      { bucket: "NOT_DUE", amount: "120.00", count: 1 },
      { bucket: "DAYS_31_60", amount: "100.00", count: 1 },
    ]),
  );
  const trend = await get(actor, "/dashboard/trends").expect(200);
  expect(trend.body).toHaveLength(6);
  expect(trend.body.at(-1).collected).toBe("20.00");
  const list = await get(
    actor,
    "/invoices?status=ISSUED&paymentStatus=PARTIALLY_PAID&overdue=true&limit=1",
  ).expect(200);
  expect(list.body).toMatchObject({ total: 1, items: [{ id: past.id }] });
});

test("BR-SEC-001/BR-AI-001 refuse foreign IDs, PDFs and assistant lookups", async () => {
  const [main, foreign] = await Promise.all([register(), register()]);
  const subject = await customer(foreign, "Confidential Other Tenant");
  const issued = await issue(
    foreign,
    (await draft(foreign, subject, dateOffset(now, -30))).id,
  );
  await get(main, "/invoices/" + issued.id).expect(404);
  await get(main, "/invoices/" + issued.id + "/pdf").expect(404);
  await get(main, "/customers/" + subject).expect(404);
  await mutation(main, "/invoices").send(draftBody(subject)).expect(404);
  await get({ ...main, orgId: foreign.orgId }, "/dashboard/summary").expect(
    403,
  );
  await pay(main, issued.id, "1").expect(404);
  const lookup = await mutation(main, "/ai/chat")
    .send({ message: "Show " + issued.number })
    .expect(200);
  expect(lookup.body).toMatchObject({ mode: "demo", references: [] });
  expect(lookup.body.text).toContain("not found");
  const overdue = await mutation(foreign, "/ai/chat")
    .send({ message: "Which invoices are overdue?" })
    .expect(200);
  expect(overdue.body.references).toEqual([
    { id: issued.id, label: issued.number, type: "invoice" },
  ]);
  expect(overdue.body.text).toContain("€120.00");
  await mutation(main, "/ai/chat")
    .send({ message: "Show overdue", organizationId: foreign.orgId })
    .expect(400);
});

test("BR-SEC-002 enforces member permissions and retains the last administrator", async () => {
  const [admin, member] = await Promise.all([register(), register()]);
  const invited = await mutation(admin, "/organizations/current/members")
    .send({ email: member.email, role: "MEMBER" })
    .expect(201);
  const actingMember = { ...member, orgId: admin.orgId };
  expect((await get(actingMember, "/auth/me").expect(200)).body.role).toBe(
    "MEMBER",
  );
  await get(actingMember, "/audit-events").expect(403);
  await get(actingMember, "/organizations/current/members").expect(403);
  const invoice = await issue(
    actingMember,
    (await draft(actingMember, await customer(actingMember))).id,
  );
  const payment = await pay(actingMember, invoice.id, "1").expect(201);
  await mutation(actingMember, "/payments/" + payment.body.id + "/reverse")
    .send({ reason: "Unauthorized reversal" })
    .expect(403);
  const me = await get(admin, "/auth/me").expect(200);
  await mutation(
    admin,
    "/organizations/current/members/" + me.body.id,
    "delete",
  ).expect(409);
  await mutation(
    admin,
    "/organizations/current/members/" + invited.body.userId,
    "delete",
  ).expect(204);
  await get(actingMember, "/invoices/" + invoice.id).expect(403);
});

test("BR-AI-001 external planner receives only the question and schemas and returns scoped results", async () => {
  const actor = await register();
  const customerId = await customer(actor, "Private Customer Display Name");
  const issued = await issue(
    actor,
    (await draft(actor, customerId, dateOffset(now, -2))).id,
  );
  let providerRequest: unknown;
  let forceFailure = false;
  const provider = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    providerRequest = JSON.parse(raw) as unknown;
    res.writeHead(forceFailure ? 503 : 200, {
      "Content-Type": "application/json",
    });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              tool_calls: [
                {
                  function: {
                    name: "getInvoiceDetails",
                    arguments: JSON.stringify({
                      number: issued.number,
                      organizationId: actor.orgId,
                    }),
                  },
                },
                {
                  function: {
                    name: "listOverdueInvoices",
                    arguments: '{"minimumDays":1,"limit":5}',
                  },
                },
              ],
            },
          },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) =>
    provider.listen(0, "127.0.0.1", resolve),
  );
  const env = {
    AI_MODE: "openai",
    AI_BASE_URL:
      "http://127.0.0.1:" + (provider.address() as AddressInfo).port + "/v1",
    AI_API_KEY: "fake-provider-test-key",
    AI_MODEL: "fake-test-model",
  };
  const previous = Object.keys(env).map(
    (key) => [key, process.env[key]] as const,
  );
  Object.assign(process.env, env);
  try {
    const result = await mutation(actor, "/ai/chat")
      .send({ message: "Which invoices are overdue?" })
      .expect(200);
    expect(result.body).toMatchObject({
      mode: "openai",
      references: [{ id: issued.id, type: "invoice" }],
    });
    expect(result.body.text).toMatch(/Oldest overdue invoices/);
    const sent = JSON.stringify(providerRequest);
    expect(sent).toContain("Which invoices are overdue?");
    expect(sent).not.toContain(actor.orgId);
    expect(sent).not.toContain("Private Customer Display Name");
    expect(sent).not.toContain(issued.number);
    forceFailure = true;
    await mutation(actor, "/ai/chat")
      .send({ message: "Which invoices are overdue?" })
      .expect(502);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) =>
      provider.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("Health endpoints and generated OpenAPI cover the deployed routes", async () => {
  await get({ cookie: "", email: "", orgId: "" }, "/health/live").expect(200);
  await get({ cookie: "", email: "", orgId: "" }, "/health/ready").expect(200);
  const openapi = await http.get("/api-docs-json").expect(200);
  const operation = openapi.body.paths["/api/v1/invoices/{id}/payments"].post;
  expect(operation.requestBody).toBeDefined();
  expect(
    operation.responses["200"].content["application/json"].schema.properties
      .amount.type,
  ).toBe("string");
  expect(operation.security).toEqual([{ ledgerflow_session: [] }]);
  expect(openapi.body.components.securitySchemes.ledgerflow_session.name).toBe(
    "ledgerflow_session",
  );
});
