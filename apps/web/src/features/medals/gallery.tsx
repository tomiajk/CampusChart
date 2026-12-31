"use client";
import Link from "next/link";
import { useState, useRef } from "react";
import { X } from "lucide-react";
import { MedalArt } from "./art";
import type { Medal } from "./model";
import { ShareCard } from "./share";

export function Gallery({
  items,
  name,
  campus,
}: {
  items: Medal[];
  name: string;
  campus?: string;
}) {
  const [selected, select] = useState<Medal | null>(null);
  const [sharing, showCard] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <div className="trophies">
        {items.map((item) => (
          <button
            key={item.id}
            aria-haspopup="dialog"
            onClick={() => {
              select(item);
              dialog.current?.showModal();
            }}
          >
            <MedalArt design={item.design} />
            <span>{item.title}</span>
            {(item.earned || item.slot) && (
              <small>
                {item.slot ? "Pinned · " : ""}
                {item.earned}
              </small>
            )}
          </button>
        ))}
      </div>
      <dialog
        className="chartDialog medalDialog"
        ref={dialog}
        aria-label={sharing ? "Share medal" : "Medal details"}
        onClose={() => {
          select(null);
          showCard(false);
        }}
      >
        <div className="dialogHead">
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {selected &&
          (sharing && campus ? (
            <>
              <h2>Share medal</h2>
              <ShareCard medal={selected} name={name} campus={campus} />
              <button onClick={() => showCard(false)}>Back to details</button>
            </>
          ) : (
            <>
              <MedalArt design={selected.design} />
              <h2>{selected.title}</h2>
              <small>
                {[selected.tier, name, campus].filter(Boolean).join(" · ")}
              </small>
              <p>{selected.description}</p>
              {!campus && (
                <p>
                  Earned {selected.earned}
                  {selected.times && selected.times > 1
                    ? " · " + selected.times + " times"
                    : ""}
                </p>
              )}
              {selected.edition && (
                <Link className="evidence" href={selected.edition}>
                  View chart ↗
                </Link>
              )}
              <div className="periodChoices">
                {campus && (
                  <button className="apply" onClick={() => showCard(true)}>
                    Share medal
                  </button>
                )}
                <button onClick={() => dialog.current?.close()}>Done</button>
              </div>
            </>
          ))}
      </dialog>
    </>
  );
}
