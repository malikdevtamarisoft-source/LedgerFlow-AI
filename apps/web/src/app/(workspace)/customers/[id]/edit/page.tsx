import { CustomerEditor } from "../../../../../features/customers";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <CustomerEditor id={(await params).id} />;
}
