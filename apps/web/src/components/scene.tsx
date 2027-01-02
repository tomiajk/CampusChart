import { AudioLines, Compass, Headphones, Music2, Sparkle, Search, Unplug } from "lucide-react";
import type { ReactNode } from "react";

const symbols = { charts: AudioLines, loading: Music2, following: Headphones,
  lost: Compass, search: Search, error: Unplug };

export function Scene({ kind, title, children, action, compact = false }: {
  kind: keyof typeof symbols;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  const Symbol = symbols[kind];
  return (
    <section className={"recordScene " + kind + (compact ? " compact" : "")}
      role={kind === "error" ? "alert" : "status"}>
      <div className="recordArt" aria-hidden="true">
        <div className="sleeveArt"><Symbol size={32} strokeWidth={1.7} /></div>
        <div className="vinylArt"><i /></div>
        <Sparkle className="starArt" fill="currentColor" />
        <Music2 className="noteArt" />
        <div className="levelsArt">{[8,17,26,15,32,22,12,24,14,7].map((h,i) =>
          <i key={i} style={{height:h, animationDelay: -0.17*i+"s"}} />)}</div>
      </div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </section>
  );
}
