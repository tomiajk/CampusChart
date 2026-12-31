import Link from "next/link";
const tabs = [
  ["Overview", "/staff"],
  ["Cases", "/staff/moderation"],
  ["Appeals", "/staff/appeals"],
  ["Administration", "/staff/admin"],
  ["Roles", "/staff/roles"],
  ["Audit logs", "/staff/audit"],
  ["Operations", "/staff/operations"],
  ["Security alerts", "/staff/operations/alerts"],
  ["Incidents", "/staff/operations/incidents"],
  ["Chart management", "/staff/charts"],
  ["Edition review", "/staff/charts/review"],
  ["Ranking simulations", "/staff/ranking"],
  ["Ranking integrity", "/staff/ranking/integrity"],
  ["Medals and awards", "/staff/awards"],
  ["Music submissions", "/staff/submissions"],
  ["Platform ownership", "/staff/links"],
  ["Editorial", "/staff/editorial"],
  ["Artist administration", "/staff/artists"],
  ["Profile media", "/staff/media"],
  ["Institutions", "/staff/institutions"],
  ["Customer support", "/staff/support"],
] as const;
export function StaffNav({ active }: { active: string }) {
  return (
    <>
      <a className="skipLink" href="#staff-content">
        Skip staff navigation
      </a>
      <nav aria-label="Staff navigation">
        {tabs.map(([name, href]) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            aria-current={
              active === name || (active === "Invitations" && name === "Roles")
                ? "page"
                : undefined
            }
          >
            {name}
          </Link>
        ))}
      </nav>
      <span id="staff-content" tabIndex={-1} />
    </>
  );
}
