import { AccountPage } from "../../../../features/account/account";
export const metadata = {
  title: "Verification status",
  robots: { index: false },
};
export const dynamic = "force-dynamic";
export default function Page() {
  return <AccountPage sample={!process.env.CC_API_ORIGIN} view="status" />;
}
