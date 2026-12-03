import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { dateOffset, decimal, money, today } from "@ledgerflow/shared";
import { hashPassword } from "./auth/auth";
import { CustomersService } from "./customers/customers";
import { InvoicesService } from "./invoices/invoices";
import { PaymentsService } from "./payments/payments";
import { createApplication } from "./platform/application";
import { configuration } from "./platform/config";
import type { Actor } from "./platform/context";
import { Database } from "./platform/database";

const customers = [
  ["Northstar Studio", "Lena Hart", "Netherlands"],
  ["Meridian Supply Co.", "Noah Laurent", "France"],
  ["Oakline Partners", "Amelia Weber", "Germany"],
  ["Cobalt Works", "Elias Novak", "Austria"],
  ["Harbor & Finch", "Maya de Vries", "Netherlands"],
  ["Pinecrest Digital", "Theo Blake", "Ireland"],
  ["Lumen Workshop", "Nina Romero", "Spain"],
  ["Atlas Retail Group", "Hugo Silva", "Portugal"],
  ["Juniper Labs", "Ava Fischer", "Germany"],
  ["Ember Hospitality", "Sofia Rossi", "Italy"],
  ["Fieldstone Creative", "Liam Moreau", "France"],
  ["Birchwood Logistics", "Clara Peeters", "Belgium"],
];
const companyId = "e52f333e-61ff-4000-8000-000000000001";
const outsideId = "e52f333e-61ff-4000-8000-000000000002";
const demoPassword = "LedgerFlow-Demo-2026!";

async function seed() {
  const settings = configuration();
  if (!settings.ALLOW_DEMO_SEED)
    throw new Error(
      "Enable ALLOW_DEMO_SEED for an isolated demonstration database.",
    );
  const app = await createApplication(true);
  try {
    const db = app.get(Database);
    if (await db.organization.findUnique({ where: { id: companyId } })) {
      if (
        (await db.invoice.count({ where: { organizationId: companyId } })) !==
          42 ||
        !(await db.invoice.count({ where: { organizationId: outsideId } }))
      ) {
        throw new Error(
          "Demo seed is incomplete. Reset the isolated demo database before retrying.",
        );
      }
      process.stdout.write("Demo records already exist.\n");
      return;
    }
    const passwordHash = await hashPassword(demoPassword);
    const organization = await db.organization.create({
      data: {
        id: companyId,
        name: "Arden & Co.",
        email: "billing@arden.example",
        country: "France",
        address: "22 Rue des Ateliers\n75011 Paris",
        taxId: "DEMO-FR-1001",
      },
    });
    const other = await db.organization.create({
      data: {
        id: outsideId,
        name: "Solstice Services",
        country: "Ireland",
        email: "billing@solstice.example",
      },
    });
    async function account(
      email: string,
      name: string,
      organizationId: string,
      role: Actor["role"],
    ) {
      const user = await db.user.create({
        data: {
          name,
          email,
          passwordHash,
          memberships: { create: { role, organizationId } },
        },
      });
      return { userId: user.id, organizationId, sessionId: "", role };
    }
    const admin = await account(
      "admin@arden.example",
      "Alex Morgan",
      organization.id,
      "ADMIN",
    );
    const member = await account(
      "member@arden.example",
      "Jamie Ellis",
      organization.id,
      "MEMBER",
    );
    const outsider = await account(
      "admin@solstice.example",
      "Morgan Casey",
      other.id,
      "ADMIN",
    );
    const customerService = app.get(CustomersService);
    const invoices = app.get(InvoicesService);
    const payments = app.get(PaymentsService);
    const records = await Promise.all(
      customers.map(([companyName, contactName, country], index) =>
        customerService.create(admin, {
          companyName,
          contactName,
          country,
          email: "billing@client" + (index + 1) + ".example",
          address: 16 + index + " Market Lane",
          phone: "",
          taxId: "",
          notes: "",
        }),
      ),
    );
    const now = today();
    for (let index = 0; index < 42; index++) {
      const actor = index % 4 === 0 ? member : admin;
      const customerId = records[index % records.length].id;
      const issueDate = dateOffset(now, -(index * 4 + 3));
      const dueDate = dateOffset(issueDate, [15, 30, 45][index % 3]);
      const isDraft = index % 11 === 8;
      const isCancelled = index % 13 === 9;
      const draft = await invoices.create(actor, {
        customerId,
        issueDate,
        dueDate,
        notes:
          "Thank you for your business. Please quote the invoice number with your payment.",
        lines: [
          {
            description: [
              "Operations consulting",
              "Implementation services",
              "Process review",
              "Managed support",
            ][index % 4],
            quantity: String(2 + (index % 7)),
            unitPrice: String(535 + ((index * 97) % 980)),
            taxRate: "20",
          },
          {
            description: "Project coordination",
            quantity: "2.5",
            unitPrice: String(120 + (index % 5) * 20),
            taxRate: "20",
          },
        ],
      });
      if (isDraft) continue;
      const invoice = await invoices.issue(actor, draft.id);
      if (isCancelled) {
        await invoices.cancel(
          actor,
          invoice.id,
          "Superseded by a revised work order.",
        );
        continue;
      }
      if ([0, 1, 3].includes(index % 5)) {
        const partial = index % 5 === 1;
        await payments.record(
          actor,
          invoice.id,
          {
            amount: partial
              ? money(decimal(invoice.total).times("0.4"))
              : invoice.total,
            paymentDate: dateOffset(
              issueDate,
              Math.min(index * 4 + 3, 4 + (index % 18)),
            ),
            method: index % 7 === 0 ? "CARD" : "BANK_TRANSFER",
            reference: "RCPT-" + String(1000 + index),
            notes: "",
          },
          randomUUID(),
        );
      }
    }
    const external = await customerService.create(outsider, {
      companyName: "Solstice Private Client",
      contactName: "",
      email: "",
      phone: "",
      address: "",
      country: "Ireland",
      taxId: "",
      notes: "",
    });
    const draft = await invoices.create(outsider, {
      customerId: external.id,
      issueDate: dateOffset(now, -54),
      dueDate: dateOffset(now, -24),
      notes: "",
      lines: [
        {
          description: "Private service agreement",
          quantity: "1",
          unitPrice: "9876.54",
          taxRate: "0",
        },
      ],
    });
    await invoices.issue(outsider, draft.id);
    process.stdout.write("Seeded two organizations and 43 invoices.\n");
  } finally {
    await app.close();
  }
}

void seed().catch((error: unknown) => {
  process.stderr.write(
    (error instanceof Error ? error.message : "Seed failed") + "\n",
  );
  process.exitCode = 1;
});
