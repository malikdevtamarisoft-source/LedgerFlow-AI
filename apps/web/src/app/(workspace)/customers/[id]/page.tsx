import { CustomerDetail } from "../../../../features/customers";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <CustomerDetail id={(await params).id} />;
}
