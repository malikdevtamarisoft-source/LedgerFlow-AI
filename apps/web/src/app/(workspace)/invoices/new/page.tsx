import { InvoiceEditor } from "../../../../features/invoices";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string | string[] }>;
}) {
  const { customer } = await searchParams;
  return (
    <InvoiceEditor
      initialCustomer={typeof customer === "string" ? customer : undefined}
    />
  );
}
