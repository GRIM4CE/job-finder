import { AddDeviceScreen } from "../../products/sign-in/entry-screens/entry-screens";

export default async function AddDevicePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  return <AddDeviceScreen code={typeof code === "string" ? code : undefined} />;
}
