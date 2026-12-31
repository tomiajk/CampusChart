import { uuid } from "../../lib/charts";

const handlePattern = /^@[\p{L}\p{N}_ .’'-]{2,40}$/u;
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ handle: string }> },
) {
  const { handle } = await params;
  const origin = process.env.CC_API_ORIGIN;
  if (!origin || !handlePattern.test(handle))
    return new Response(null, { status: 404, headers });
  try {
    const result = await fetch(
      new URL("/@" + encodeURIComponent(handle.slice(1)), origin),
      {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(3500),
      },
    );
    if (result.status === 404)
      return new Response(null, { status: 404, headers });
    let path: string;
    if (result.status === 307) {
      // Old public names resolve to a current handle on this site only.
      const location = result.headers.get("Location") ?? "";
      const next = decodeURIComponent(location.slice(1));
      if (
        !location.startsWith("/@") ||
        !handlePattern.test(next) ||
        next === handle
      )
        throw Error();
      path = "/@" + encodeURIComponent(next.slice(1));
    } else {
      if (!result.ok) throw Error();
      const artist = await result.json();
      path = "/artists/" + uuid.parse(artist.artist_id);
    }
    return new Response(null, {
      status: 307,
      headers: { ...headers, Location: path },
    });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
