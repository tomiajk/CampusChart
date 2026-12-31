import { latest } from "../../../services/charts";

export async function GET() {
  const charts = await latest(0).catch(() => null);
  return new Response(null, { status: charts ? 204 : 503 });
}
