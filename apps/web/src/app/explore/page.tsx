import { cookies } from "next/headers";
import { read } from "../../services/charts";
import { Explore } from "../../features/discovery/explore";
import { discover } from "../../services/discovery";
export const dynamic = "force-dynamic";
export const metadata = { title: "Explore" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["q", "type", "genre", "institution", "cursor", "clean"]) {
    const value = query[key];
    if (typeof value === "string" && value) params.set(key, value);
  }
  if (!process.env.CC_API_ORIGIN) return <Explore />;
  // Search and public highlights can be deployed independently.
  const [flags, data, home] = await Promise.all([
    read("capabilities").catch(() => null),
    discover(params),
    params.size ? discover(new URLSearchParams()).catch(() => null) : null,
  ]);
  const connected = {
    signedIn: (await cookies()).has("__Host-cc-access"),
    features: Array.isArray(flags?.capabilities) ? flags.capabilities : [],
  };
  const options = params.size ? (home?.sections ?? {}) : data.sections;
  return <Explore {...connected} data={data} options={options} />;
}
