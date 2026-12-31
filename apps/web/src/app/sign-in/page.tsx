import { Shell } from "../../features/account/shell";
export const metadata = { title: "Sign in", robots: { index: false } };
export const dynamic = "force-dynamic";
export default function Page() {
  return <Shell mode="sign-in" />;
}
