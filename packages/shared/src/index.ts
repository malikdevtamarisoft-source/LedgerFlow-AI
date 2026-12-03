import Decimal from "decimal.js";
import { z } from "zod";

export const CURRENCY = "EUR";
const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const two = (amount: Decimal) => amount.toDecimalPlaces(2);
export const money = (amount: Decimal.Value) => new Money(amount).toFixed(2);
export const decimal = (value: Decimal.Value) => new Money(value);
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).default("");
const email = z.email().max(254);
const optionalEmail = z.union([email, z.literal("")]).default("");

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});
export const registrationSchema = loginSchema.extend({
  password: z.string().min(12).max(128),
  name: text(100).min(1),
  organization: text(140).min(1),
});
export const organizationSchema = z.strictObject({
  name: text(140).min(1),
  email: optionalEmail,
  address: optionalText(500),
  country: optionalText(100),
  taxId: optionalText(64),
});
export const customerSchema = z.strictObject({
  companyName: text(160).min(1),
  contactName: optionalText(120),
  email: optionalEmail,
  phone: optionalText(48),
  address: optionalText(500),
  country: optionalText(100),
  taxId: optionalText(64),
  notes: optionalText(2000),
});
export const roleSchema = z.enum(["ADMIN", "MEMBER"]);
export const membershipSchema = z.strictObject({ email, role: roleSchema });
export const memberRoleSchema = z.strictObject({ role: roleSchema });
export const dateSchema = z.iso
  .date()
  .refine((value) => value >= "1900-01-01", "Dates must be in or after 1900");
const moneyPattern = /^\d{1,10}(?:\.\d{1,2})?$/;
const quantityPattern = /^\d{1,5}(?:\.\d{1,3})?$/;
const taxPattern = /^\d{1,3}(?:\.\d{1,2})?$/;
export const moneyInput = z
  .string()
  .regex(moneyPattern, "Use up to two decimal places");
export const lineSchema = z.strictObject({
  description: text(300).min(1),
  quantity: z
    .string()
    .regex(quantityPattern, "Use up to three decimal places")
    .refine(
      (value) => quantityPattern.test(value) && decimal(value).gt(0),
      "Quantity must be positive",
    ),
  unitPrice: moneyInput,
  taxRate: z
    .string()
    .regex(taxPattern)
    .refine(
      (value) => taxPattern.test(value) && decimal(value).lte(100),
      "Tax must be between 0 and 100",
    ),
});
export const invoiceSchema = z
  .strictObject({
    customerId: z.uuid(),
    issueDate: dateSchema,
    dueDate: dateSchema,
    notes: optionalText(2000),
    lines: z.array(lineSchema).min(1).max(100),
  })
  .refine((value) => value.dueDate >= value.issueDate, {
    path: ["dueDate"],
    message: "Due date cannot precede issue date",
  });
export const paymentMethods = [
  "BANK_TRANSFER",
  "CASH",
  "CARD",
  "CHEQUE",
  "OTHER",
] as const;
export const paymentSchema = z.strictObject({
  amount: moneyInput.refine(
    (value) => moneyPattern.test(value) && decimal(value).gt(0),
    "Payment must be positive",
  ),
  paymentDate: dateSchema,
  method: z.enum(paymentMethods),
  reference: optionalText(160),
  notes: optionalText(1000),
});
export const reasonSchema = z.strictObject({ reason: text(500).min(3) });
export const states = ["DRAFT", "ISSUED", "CANCELLED"] as const;
export const paymentStates = ["UNPAID", "PARTIALLY_PAID", "PAID"] as const;
export const today = (now = new Date()) => now.toISOString().slice(0, 10);
export const utcDate = (value: string) => new Date(value + "T00:00:00.000Z");
export function dateOffset(value: string, days: number) {
  const date = utcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return today(date);
}
export const agingBuckets = [
  "NOT_DUE",
  "DAYS_1_30",
  "DAYS_31_60",
  "DAYS_61_90",
  "DAYS_91_PLUS",
] as const;
export const agingThresholds = [0, 30, 60, 90] as const;
export function agingBucket(
  due: string,
  asOf: string,
): (typeof agingBuckets)[number] {
  const days = (utcDate(asOf).getTime() - utcDate(due).getTime()) / 86_400_000;
  if (days <= agingThresholds[0]) return "NOT_DUE";
  if (days <= agingThresholds[1]) return "DAYS_1_30";
  if (days <= agingThresholds[2]) return "DAYS_31_60";
  if (days <= agingThresholds[3]) return "DAYS_61_90";
  return "DAYS_91_PLUS";
}

export type CustomerInput = z.output<typeof customerSchema>;
export type InvoiceInput = z.output<typeof invoiceSchema>;
export type InvoiceLineInput = z.output<typeof lineSchema>;
export type PaymentInput = z.output<typeof paymentSchema>;

export function calculateInvoice(lines: InvoiceLineInput[]) {
  const calculated = lines.map((line, index) => {
    const subtotal = two(decimal(line.quantity).times(line.unitPrice));
    const tax = two(subtotal.times(line.taxRate).div(100));
    return {
      ...line,
      position: index + 1,
      subtotal: money(subtotal),
      tax: money(tax),
      total: money(subtotal.plus(tax)),
    };
  });
  const sum = (field: "subtotal" | "tax" | "total") =>
    money(
      calculated.reduce((amount, line) => amount.plus(line[field]), decimal(0)),
    );
  return {
    lines: calculated,
    subtotal: sum("subtotal"),
    tax: sum("tax"),
    total: sum("total"),
  };
}

export function invoiceBalances(
  state: (typeof states)[number],
  total: string,
  paid: string,
  due: string,
  asOf = today(),
) {
  const outstanding =
    state === "ISSUED" ? decimal(total).minus(paid) : decimal(0);
  const paymentStatus =
    state !== "ISSUED"
      ? null
      : outstanding.isZero()
        ? "PAID"
        : decimal(paid).isZero()
          ? "UNPAID"
          : "PARTIALLY_PAID";
  return {
    outstanding: money(outstanding),
    paymentStatus,
    overdue: state === "ISSUED" && outstanding.gt(0) && due < asOf,
  };
}
