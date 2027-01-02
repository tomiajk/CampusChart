"use client";
import Link from "next/link";
import { useRef } from "react";
import { PanelsTopLeft, Disc3, ShieldCheck, Radio, Users, LayoutGrid, X, ArrowUpRight } from "lucide-react";

const groups = [
  ["Workspace", PanelsTopLeft, [
    ["Public charts", "/"], ["Administration", "/staff/admin"], ["Overview", "/staff"],
    ["Roles", "/staff/roles"], ["Audit logs", "/staff/audit"],
  ]],
  ["Music & artists", Disc3, [
    ["Music submissions", "/staff/submissions"], ["Platform ownership", "/staff/links"],
    ["Artist administration", "/staff/artists"], ["Profile media", "/staff/media"],
  ]],
  ["Charts & discovery", Radio, [
    ["Chart management", "/staff/charts"], ["Edition review", "/staff/charts/review"],
    ["Ranking simulations", "/staff/ranking"], ["Ranking integrity", "/staff/ranking/integrity"],
    ["Medals and awards", "/staff/awards"], ["Editorial", "/staff/editorial"],
  ]],
  ["Community", Users, [
    ["Cases", "/staff/moderation"], ["Appeals", "/staff/appeals"],
    ["Institutions", "/staff/institutions"], ["Customer support", "/staff/support"],
  ]],
  ["Platform health", ShieldCheck, [
    ["Operations", "/staff/operations"], ["Security alerts", "/staff/operations/alerts"],
    ["Incidents", "/staff/operations/incidents"],
  ]],
] as const;

export function StaffNav({ active }: { active: string }) {
  const menu = useRef<HTMLDialogElement>(null);
  return (
    <>
      <a className="skipLink" href="#staff-content">Skip staff navigation</a>
      <button type="button" className="workspaceOpen" aria-haspopup="dialog"
        onClick={() => menu.current?.showModal()}>
        <LayoutGrid size={18} /> Workspace menu
      </button>
      <dialog className="workspaceDialog" ref={menu} aria-label="Staff workspace"
        onClick={(event) => { if (event.target === menu.current) menu.current.close(); }}>
        <div>
          <div className="workspaceTop">
            <strong>Staff workspace</strong>
            <button type="button" aria-label="Close menu" onClick={() => menu.current?.close()}><X size={20} /></button>
          </div>
          <nav aria-label="Staff navigation">
            {groups.map(([group, Icon, links]) => (
              <div key={group}>
                <h3><Icon size={17} />{group}</h3>
                {links.map(([name, href]) => (
                  <Link key={href} href={href} prefetch={false}
                    onClick={() => menu.current?.close()}
                    aria-current={active === name || (active === "Invitations" && name === "Roles") ? "page" : undefined}>
                    {name}<ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
      </dialog>
      <span id="staff-content" tabIndex={-1} />
    </>
  );
}
