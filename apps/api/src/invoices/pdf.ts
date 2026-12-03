import { PassThrough } from "node:stream";
import PDFDocument from "pdfkit";
import { z } from "zod";

const billing = z.object({
  name: z.string(),
  email: z.string(),
  address: z.string(),
  country: z.string(),
  taxId: z.string(),
});
type PdfInvoice = {
  number: string;
  state: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  notes: string;
  subtotal: string;
  tax: string;
  total: string;
  customerSnapshot: unknown;
  organizationSnapshot: unknown;
  lines: {
    description: string;
    quantity: string;
    unitPrice: string;
    taxRate: string;
    tax: string;
    total: string;
  }[];
};

export function invoicePdf(invoice: PdfInvoice) {
  const doc = new PDFDocument({
    size: "A4",
    margin: 48,
    info: { Title: invoice.number, Author: "LedgerFlow AI" },
  });
  const output = new PassThrough();
  doc.pipe(output);
  const organization = billing.parse(invoice.organizationSnapshot);
  const customer = billing.parse(invoice.customerSnapshot);
  const accent = "#173b70";
  const ink = "#172238";
  const left = 48;
  const width = 499;
  const columns = [left, 270, 317, 389, 460];
  const currency = invoice.currency;
  doc
    .fillColor(accent)
    .font("Helvetica-Bold")
    .fontSize(25)
    .text("Invoice", left, 48);
  doc.fillColor(ink).fontSize(12).text(invoice.number);
  doc
    .font("Helvetica")
    .fontSize(10)
    .text(
      "Issued " +
        invoice.issueDate +
        "   |   Due " +
        invoice.dueDate +
        "   |   " +
        currency,
    );
  if (invoice.state === "CANCELLED")
    doc.fillColor("#ab2535").font("Helvetica-Bold").text("CANCELLED");
  const block = (
    label: string,
    value: z.infer<typeof billing>,
    x: number,
    y: number,
  ) => {
    doc.fillColor(accent).font("Helvetica-Bold").fontSize(9).text(label, x, y);
    doc
      .fillColor(ink)
      .fontSize(11)
      .text(value.name, x, doc.y + 4, { width: 225 });
    doc
      .font("Helvetica")
      .fontSize(9)
      .text(
        [
          value.address,
          value.country,
          value.email,
          value.taxId && "Tax ID " + value.taxId,
        ]
          .filter(Boolean)
          .join("\n"),
        { width: 225 },
      );
    return doc.y;
  };
  const senderEnd = block("FROM", organization, left, 132);
  const recipientEnd = block("BILL TO", customer, 306, 132);
  let y = Math.max(senderEnd, recipientEnd) + 22;
  function tableHeader() {
    doc.rect(left - 5, y, width + 10, 23).fill("#eaf0f9");
    doc.fillColor(accent).font("Helvetica-Bold").fontSize(9);
    ["Description", "Qty", "Unit price", "Tax", "Line total"].forEach(
      (label, i) =>
        doc.text(label, columns[i], y + 7, {
          width: i === 0 ? 205 : 83,
          lineBreak: false,
        }),
    );
    y += 30;
  }
  tableHeader();
  for (const line of invoice.lines) {
    const height = Math.max(
      25,
      doc
        .font("Helvetica")
        .fontSize(9)
        .heightOfString(line.description, { width: 210 }) + 13,
    );
    if (y + height > 762) {
      doc.addPage();
      y = 48;
      tableHeader();
    }
    doc
      .fillColor(ink)
      .font("Helvetica")
      .fontSize(9)
      .text(line.description, left, y, { width: 210 });
    [
      line.quantity,
      line.unitPrice,
      line.taxRate + "% (" + line.tax + ")",
      line.total,
    ].forEach((value, index) =>
      doc.text(value, columns[index + 1], y, { width: 85, lineBreak: false }),
    );
    y += height;
    doc
      .moveTo(left, y - 6)
      .lineTo(left + width, y - 6)
      .strokeColor("#e0e6ef")
      .stroke();
  }
  if (y + 112 > 762) {
    doc.addPage();
    y = 48;
  }
  doc
    .fillColor(ink)
    .fontSize(10)
    .text("Subtotal", 350, y + 8, { continued: false });
  doc.text(invoice.subtotal + " " + currency, 450, y + 8);
  doc.text("Tax", 350, y + 26);
  doc.text(invoice.tax + " " + currency, 450, y + 26);
  doc
    .fillColor(accent)
    .font("Helvetica-Bold")
    .text("Total", 350, y + 49);
  doc.text(invoice.total + " " + currency, 450, y + 49);
  if (invoice.notes) {
    doc
      .fillColor(accent)
      .font("Helvetica-Bold")
      .text("Notes", left, y + 85);
    doc
      .fillColor(ink)
      .font("Helvetica")
      .text(invoice.notes, left, doc.y + 4, { width });
  }
  doc.end();
  return output;
}
