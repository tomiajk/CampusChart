// A sample page also returns 200. Check the configured API and rendered page.
const options = { signal: AbortSignal.timeout(5000), redirect: "error" };
try {
  const origin = new URL(process.env.CC_API_ORIGIN);
  const home = "http://127.0.0.1:" + (process.env.PORT || "3000");
  const [api, web] = await Promise.all([
    fetch(new URL("/health/ready", origin), options),
    fetch(home, options),
  ]);
  const body = await web.text();
  if (
    api.status !== 204 ||
    web.status !== 200 ||
    !body.includes("<h1>Latest charts</h1>") ||
    body.includes("Current charts are disabled.") ||
    body.includes("Sample data")
  )
    throw Error();
} catch {
  console.error("Public chart service is not ready");
  process.exitCode = 1;
}
