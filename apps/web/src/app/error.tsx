"use client";
export default function ErrorPage() {
  return (
    <section role="alert">
      <h1>Page unavailable</h1>
      <button onClick={() => window.location.reload()}>Try again</button>
    </section>
  );
}
