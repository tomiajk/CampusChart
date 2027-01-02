export function Loading({ label = "Loading…", overlay = false }: {
  label?: string;
  overlay?: boolean;
}) {
  return (
    <span className={overlay ? "pulseCC overlayCC" : "pulseCC"} role="status">
      <span className="meterCC" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ animationDelay: -i * 0.14 + "s" }} />
        ))}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
