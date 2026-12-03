import {
  BadGatewayException,
  Controller,
  GatewayTimeoutException,
  Get,
  HttpCode,
  Injectable,
  Logger,
  Module,
  Post,
} from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import { dateOffset, today } from "@ledgerflow/shared";
import { CustomersModule, CustomersService } from "../customers/customers";
import { DashboardModule, DashboardService } from "../dashboard/dashboard";
import { InvoicesModule, InvoicesService } from "../invoices/invoices";
import { configuration } from "../platform/config";
import { CurrentActor, type Actor } from "../platform/context";
import { BodyDoc, Input } from "../platform/http";

const maxTools = 3;
const chatSchema = z.strictObject({
  message: z.string().trim().min(1).max(1200),
});
const noArguments = z.strictObject({});
const monthArgument = z.strictObject({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});
const invoiceArgument = z.strictObject({
  number: z.string().regex(/^INV-\d{4}-\d{6,10}$/),
});
export const toolSchemas = {
  getFinancialSummary: noArguments,
  listOverdueInvoices: z.strictObject({
    minimumDays: z.number().int().min(1).max(3650),
    limit: z.number().int().min(1).max(10),
  }),
  getCustomerBalance: z.strictObject({
    companyName: z.string().trim().min(1).max(160),
  }),
  getInvoiceDetails: invoiceArgument,
  getReceivablesAging: noArguments,
  getMonthlyCollections: monthArgument,
  getMonthlyInvoiced: monthArgument,
  getTopCustomers: noArguments,
  draftPaymentReminder: invoiceArgument,
};
const descriptions: Record<keyof typeof toolSchemas, string> = {
  getFinancialSummary:
    "Get all-time issued totals, cash collected, and outstanding and overdue receivables.",
  listOverdueInvoices:
    "Get oldest overdue invoices. For more than 30 days use minimumDays 31.",
  getCustomerBalance:
    "Find the outstanding and overdue balance for an exact company name.",
  getInvoiceDetails: "Look up an invoice by its issued invoice number.",
  getReceivablesAging: "Get the five receivables aging buckets.",
  getMonthlyCollections:
    "Get effective cash collections for the current or specified YYYY-MM month.",
  getMonthlyInvoiced:
    "Get the amount invoiced in the current or specified YYYY-MM month.",
  getTopCustomers: "Find customers with the highest outstanding balances.",
  draftPaymentReminder:
    "Draft a reminder for an overdue invoice by its exact invoice number. Nothing is sent.",
};
type ToolCall = { name: string; args: unknown };
export interface AssistantPlanner {
  plan(message: string): Promise<ToolCall[]>;
}
type Reference = { id: string; label: string; type: "invoice" | "customer" };
type Answer = { text: string; references: Reference[] };
const answer = (text: string, references: Reference[] = []): Answer => ({
  text,
  references,
});
const eur = (value: string) => "€" + value;
const agingLabels = {
  NOT_DUE: "Not yet due",
  DAYS_1_30: "1–30 days",
  DAYS_31_60: "31–60 days",
  DAYS_61_90: "61–90 days",
  DAYS_91_PLUS: "Over 90 days",
};

export class DemoPlanner implements AssistantPlanner {
  async plan(message: string): Promise<ToolCall[]> {
    const text = message.toLowerCase();
    const number = message.toUpperCase().match(/\bINV-\d{4}-\d{6,10}\b/)?.[0];
    if (number)
      return [
        {
          name: /remind|draft/.test(text)
            ? "draftPaymentReminder"
            : "getInvoiceDetails",
          args: { number },
        },
      ];
    if (/remind|draft.*payment/.test(text)) return [];
    if (/aging|ageing/.test(text))
      return [{ name: "getReceivablesAging", args: {} }];
    if (/highest|largest|top customers|owe us|follow up.*first/.test(text))
      return [{ name: "getTopCustomers", args: {} }];
    if (/overdue|past due/.test(text)) {
      const days = text.match(/(\d{1,4})\s*days?/)?.[1];
      const inclusive = /at least/.test(text);
      const minimumDays = days
        ? Math.max(1, Math.min(3650, Number(days) + (inclusive ? 0 : 1)))
        : 1;
      return [
        { name: "listOverdueInvoices", args: { minimumDays, limit: 10 } },
      ];
    }
    if (
      /month|\d{4}-\d{2}/.test(text) &&
      /collect|cash|received|invoiced|billed/.test(text)
    ) {
      const name = /collect|cash|received/.test(text)
        ? "getMonthlyCollections"
        : "getMonthlyInvoiced";
      return [
        {
          name,
          args: {
            month:
              text.match(/\b\d{4}-\d{2}\b/)?.[0] ??
              (/last month/.test(text)
                ? dateOffset(today().slice(0, 7) + "-01", -1).slice(0, 7)
                : undefined),
          },
        },
      ];
    }
    const company = message.match(
      /(?:balance (?:for|of)|how much does)\s+(.+?)(?:\s+owe)?[?.!]*$/i,
    )?.[1];
    if (company)
      return [{ name: "getCustomerBalance", args: { companyName: company } }];
    if (
      /receivable|summary|invoiced|outstanding|collect|invoice|financial/.test(
        text,
      )
    )
      return [{ name: "getFinancialSummary", args: {} }];
    return [];
  }
}

const providerResponse = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          tool_calls: z
            .array(
              z.object({
                function: z.object({
                  name: z.string(),
                  arguments: z.string().max(3000),
                }),
              }),
            )
            .optional(),
        }),
      }),
    )
    .min(1),
});
class OpenAiCompatiblePlanner implements AssistantPlanner {
  private readonly logger = new Logger(OpenAiCompatiblePlanner.name);
  async plan(message: string): Promise<ToolCall[]> {
    const settings = configuration();
    const base =
      settings.AI_BASE_URL ||
      (settings.AI_MODE === "ollama"
        ? "http://localhost:11434/v1"
        : "https://api.openai.com/v1");
    const controller = AbortSignal.timeout(12_000);
    try {
      const response = await fetch(
        base.replace(/\/+$/, "") + "/chat/completions",
        {
          method: "POST",
          redirect: "error",
          signal: controller,
          headers: {
            "Content-Type": "application/json",
            ...(settings.AI_API_KEY
              ? { Authorization: "Bearer " + settings.AI_API_KEY }
              : {}),
          },
          body: JSON.stringify({
            model: settings.AI_MODEL,
            messages: [
              {
                role: "system",
                content:
                  "Select up to three read-only receivables tools for the question. Only use the provided schemas. If unsupported or missing required information, make no calls. Never supply authorization data.",
              },
              { role: "user", content: message },
            ],
            tools: Object.entries(toolSchemas).map(([name, schema]) => ({
              type: "function",
              function: {
                name,
                description: descriptions[name as keyof typeof descriptions],
                parameters: z.toJSONSchema(schema, { io: "input" }),
              },
            })),
            tool_choice: "auto",
          }),
        },
      );
      if (!response.ok) throw new Error("Provider HTTP " + response.status);
      const parsed = providerResponse.parse(await response.json());
      return (parsed.choices[0].message.tool_calls ?? [])
        .slice(0, maxTools)
        .map((call) => ({
          name: call.function.name,
          args: JSON.parse(call.function.arguments) as unknown,
        }));
    } catch (error) {
      this.logger.warn({
        event: "assistant_provider_failure",
        timedOut: controller.aborted,
        errorType: error instanceof Error ? error.constructor.name : "unknown",
      });
      if (controller.aborted)
        throw new GatewayTimeoutException(
          "The AI provider timed out. Try again.",
        );
      throw new BadGatewayException(
        "The AI provider is currently unavailable.",
      );
    }
  }
}

@Injectable()
export class FinancialTools {
  constructor(
    private readonly dashboards: DashboardService,
    private readonly invoices: InvoicesService,
    private readonly customers: CustomersService,
  ) {}
  async execute(actor: Actor, call: ToolCall): Promise<Answer | null> {
    switch (call.name) {
      case "getFinancialSummary": {
        if (!toolSchemas.getFinancialSummary.safeParse(call.args).success)
          return null;
        const result = await this.dashboards.financialSummary(actor);
        return answer(
          "Across " +
            result.issuedCount +
            " issued invoices, your organization has invoiced " +
            eur(result.invoiced) +
            " and collected " +
            eur(result.collected) +
            ". Outstanding receivables are " +
            eur(result.outstanding) +
            ", including " +
            eur(result.overdue) +
            " overdue across " +
            result.overdueCount +
            " invoices. Balances as of " +
            result.asOf +
            " (UTC).",
        );
      }
      case "listOverdueInvoices": {
        const input = toolSchemas.listOverdueInvoices.safeParse(call.args);
        if (!input.success) return null;
        const rows = await this.invoices.overdueForAssistant(
          actor,
          input.data.minimumDays,
          input.data.limit,
        );
        if (!rows.length)
          return answer(
            "No outstanding invoices are at least " +
              input.data.minimumDays +
              " days overdue.",
          );
        return answer(
          "Oldest overdue invoices (up to " +
            input.data.limit +
            " shown)\n" +
            rows
              .map(
                (row) =>
                  "• " +
                  row.number +
                  " · " +
                  row.customer +
                  " · " +
                  eur(row.outstanding) +
                  " outstanding · due " +
                  row.dueDate,
              )
              .join("\n"),
          rows.map((row) => ({
            id: row.id,
            label: row.number ?? "Invoice",
            type: "invoice",
          })),
        );
      }
      case "getTopCustomers": {
        if (!toolSchemas.getTopCustomers.safeParse(call.args).success)
          return null;
        const rows = await this.dashboards.topCustomers(actor);
        return answer(
          rows.length
            ? "Highest outstanding customer balances\n" +
                rows
                  .map(
                    (row) =>
                      "• " + row.companyName + " · " + eur(row.outstanding),
                  )
                  .join("\n")
            : "No customers have outstanding balances.",
          rows.map((row) => ({
            id: row.id,
            label: row.companyName,
            type: "customer",
          })),
        );
      }
      case "getReceivablesAging": {
        if (!toolSchemas.getReceivablesAging.safeParse(call.args).success)
          return null;
        const rows = await this.dashboards.aging(actor);
        return answer(
          "Receivables aging\n" +
            rows
              .map(
                (row) =>
                  "• " +
                  agingLabels[row.bucket] +
                  " · " +
                  eur(row.amount) +
                  " (" +
                  row.count +
                  " invoices)",
              )
              .join("\n"),
        );
      }
      case "getMonthlyCollections":
      case "getMonthlyInvoiced": {
        const input = toolSchemas.getMonthlyCollections.safeParse(call.args);
        if (!input.success) return null;
        const month = input.data.month ?? today().slice(0, 7);
        const trend = (await this.dashboards.trends(actor)).find(
          (row) => row.month === month,
        );
        if (!trend)
          return answer(
            "That month is outside the six-month reporting window.",
          );
        return answer(
          call.name === "getMonthlyCollections"
            ? "Your organization collected " +
                eur(trend.collected) +
                " in " +
                month +
                " from effective payments."
            : "Your organization invoiced " +
                eur(trend.invoiced) +
                " in " +
                month +
                " across issued invoices.",
        );
      }
      case "getCustomerBalance": {
        const input = toolSchemas.getCustomerBalance.safeParse(call.args);
        if (!input.success) return null;
        const result = await this.customers.balanceForAssistant(
          actor,
          input.data.companyName,
        );
        if (result.match !== "found")
          return answer(
            result.match === "ambiguous"
              ? "Multiple customers have that name. Open Customers to select the correct record."
              : "No customer with that exact company name was found in your organization.",
          );
        return answer(
          result.companyName +
            " has " +
            eur(result.outstanding) +
            " outstanding, including " +
            eur(result.overdue) +
            " overdue.",
          [{ id: result.id, label: result.companyName, type: "customer" }],
        );
      }
      case "getInvoiceDetails":
      case "draftPaymentReminder": {
        const input = invoiceArgument.safeParse(call.args);
        if (!input.success) return null;
        const invoice = await this.invoices.forAssistant(
          actor,
          input.data.number,
        );
        if (!invoice)
          return answer(
            "That invoice number was not found in your organization.",
          );
        const refs: Reference[] = [
          { id: invoice.id, label: input.data.number, type: "invoice" },
        ];
        if (call.name === "getInvoiceDetails")
          return answer(
            input.data.number +
              " · " +
              invoice.customer +
              "\nTotal " +
              eur(invoice.total) +
              " · outstanding " +
              eur(invoice.outstanding) +
              " · due " +
              invoice.dueDate +
              "\n" +
              invoice.state +
              (invoice.paymentStatus
                ? " · " +
                  invoice.paymentStatus.replaceAll("_", " ").toLowerCase()
                : "") +
              (invoice.overdue ? " · overdue" : ""),
            refs,
          );
        if (!invoice.overdue)
          return answer(
            "A payment reminder requires an overdue invoice with an outstanding balance.",
            refs,
          );
        return answer(
          "Subject: Payment reminder for " +
            input.data.number +
            "\n\nHello " +
            invoice.customer +
            " team,\n\nI’m following up on invoice " +
            input.data.number +
            ", which was due on " +
            invoice.dueDate +
            ". The remaining balance is " +
            eur(invoice.outstanding) +
            ". Could you confirm when we can expect payment? If payment has already been sent, please share the reference so we can reconcile it.\n\nThank you,\nAccounts Receivable",
          refs,
        );
      }
      default:
        return null;
    }
  }
}

@Injectable()
class AssistantService {
  constructor(private readonly tools: FinancialTools) {}
  async chat(actor: Actor, message: string) {
    const mode = configuration().AI_MODE;
    const planner: AssistantPlanner =
      mode === "demo" ? new DemoPlanner() : new OpenAiCompatiblePlanner();
    const calls = await planner.plan(message);
    const results = await Promise.all(
      calls.slice(0, maxTools).map((call) => this.tools.execute(actor, call)),
    );
    const answers = results.filter(
      (result): result is Answer => result !== null,
    );
    return {
      mode,
      text:
        answers.map((item) => item.text).join("\n\n") ||
        "I need a supported receivables question. Try asking for overdue invoices, this month’s collections, a customer balance, or a reminder with an invoice number.",
      references: [
        ...new Map(
          answers
            .flatMap((item) => item.references)
            .map((ref) => [ref.id, ref]),
        ).values(),
      ],
    };
  }
}

@ApiTags("Assistant")
@ApiCookieAuth("ledgerflow_session")
@Controller("ai")
class AssistantController {
  constructor(private readonly assistant: AssistantService) {}
  @Get("mode")
  mode() {
    return { mode: configuration().AI_MODE };
  }
  @Post("chat")
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @BodyDoc(chatSchema)
  chat(
    @CurrentActor() actor: Actor,
    @Input(chatSchema) input: z.output<typeof chatSchema>,
  ) {
    return this.assistant.chat(actor, input.message);
  }
}
@Module({
  imports: [DashboardModule, InvoicesModule, CustomersModule],
  providers: [AssistantService, FinancialTools],
  controllers: [AssistantController],
})
export class AssistantModule {}
