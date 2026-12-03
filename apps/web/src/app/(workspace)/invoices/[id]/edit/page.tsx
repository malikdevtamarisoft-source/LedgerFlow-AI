import { InvoiceEditor } from "../../../../../features/invoices";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <InvoiceEditor id={(await params).id} />;
}
