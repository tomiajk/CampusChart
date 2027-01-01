// Cookie forwarding requires an explicit trusted web origin. Reject cross-site
// mutations before sending any credentials or body to the fixed Go upstream.
async function proxy(request: Request) {
  const site = process.env.CC_WEB_ORIGIN;
  const mutation = request.method !== "GET";
  if (mutation && (!site || request.headers.get("origin") !== site ||
      request.headers.get("x-cc-request") !== "1" ||
      request.headers.get("sec-fetch-site") === "cross-site"))
    return new Response(null, { status: 403 });
  const headers = new Headers();
  if (site) {
    for (const key of ["content-type", "x-cc-request", "x-cc-approval", "x-cc-reason", "user-agent"]) {
      const value = request.headers.get(key);
      if (value) headers.set(key, value);
    }
    const cookies = request.headers.get("cookie")?.split(/; */)
      .filter((item) => /^__Host-cc-(access|refresh|staff|google)=/.test(item)).join("; ");
    if (cookies) headers.set("cookie", cookies);
  }
  const origin = process.env.CC_API_ORIGIN;
  if (!origin) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const upload = request.method === "POST" &&
    (url.pathname === "/v1/me/media" || url.pathname === "/v1/me/artwork");
  const target = new URL(origin);
  target.pathname = url.pathname;
  target.search = url.search;
  try {
    const upstream = await fetch(target, {
      method: request.method,
      ...(site ? { headers } : {}),
      ...(mutation && request.body ? { body: request.body, duplex: "half" } : {}),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(upload ? 65000 : 8000),
    });
    const response = new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
    if (site) {
      for (const cookie of upstream.headers.getSetCookie())
        if (/^__Host-cc-(access|refresh|staff|google)=/.test(cookie))
          response.headers.append("Set-Cookie", cookie);
      for (const name of ["content-disposition", "retry-after"]) {
        const value = upstream.headers.get(name);
        if (value) response.headers.set(name, value);
      }
    }
    return response;
  } catch {
    return new Response(null, { status: 503 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
