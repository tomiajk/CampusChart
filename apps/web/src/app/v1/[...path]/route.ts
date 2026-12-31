// Public staging forwards anonymous reads only. Never relay browser credentials.
export async function GET(request: Request) {
  const origin = process.env.CC_API_ORIGIN;
  if (!origin) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const target = new URL(origin);
  target.pathname = url.pathname;
  target.search = url.search;
  try {
    const upstream = await fetch(target, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
