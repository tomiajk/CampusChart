import { uuid } from "../../lib/charts";

const handlePattern = /^@[\p{L}\p{N}_ .’'-]{2,40}$/u;
const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
// Route handlers bypass the App Router's not-found boundary. Keep failures
// generic so private, renamed and unknown handles never leak profile details.
function unavailable(status: 404 | 503) {
  const title = status === 404 ? "Page not found" : "Page unavailable";
  const detail = status === 404
    ? "The page may have moved, or the link may be out of date."
    : "We couldn’t reach the artist directory. Please try again shortly.";
  return new Response(`<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} · CampusCharts</title><link rel="icon" href="/chart-64.png">
    <link rel="stylesheet" href="/status.css"></head>
    <body><header><a href="/"><img src="/chart-64.png" width="40" height="40" alt="">CampusCharts</a></header>
    <main><img src="/chart-192.png" alt="" width="138" height="138">
    <h1>${status} · ${title}</h1><p>${detail}</p><a href="/">Back to charts</a></main></body></html>`,
    {status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" }});
}
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ handle: string }> },
) {
  const { handle } = await params;
  const origin = process.env.CC_API_ORIGIN;
  if (!origin || !handlePattern.test(handle))
    return unavailable(404);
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
      return unavailable(404);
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
    return unavailable(503);
  }
}
