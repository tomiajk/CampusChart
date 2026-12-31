"use client";
import * as Tabs from "@radix-ui/react-tabs";
import { Globe2, MapPin } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Board from "../../components/board";
import { periods } from "../campuses/model";
import { schools, label } from "../campuses/sample";
import { sample } from "./sample";
import { editionCounts } from "./history";
import { chartUrl, selection, type Choice } from "./selection";
import { Filters, Editions } from "./controls";
import { OfflineCharts } from "./offline";
export default function Preview() {
  const params = useSearchParams();
  const choice = selection(params);
  const { song, period, offset, school } = choice;
  const scope = school || "Nationwide";
  const entries = sample(song, period, offset, school);
  const dates = Array.from({ length: editionCounts[period] }, (_, n) =>
    label(period, n),
  );
  function change(patch: Partial<Choice>) {
    window.history.replaceState(null, "", chartUrl({ ...choice, ...patch }));
  }
  return (
    <Tabs.Root
      value={song ? "song" : "artist"}
      onValueChange={(v) => change({ song: v === "song" })}
    >
      {school && <Link href={"/campuses/" + school}>← Campus overview</Link>}
      <div className="chartHeading">
        <h1>
          {periods[period]}{" "}
          {school ? (song ? "song" : "artist") + " chart" : "charts"}
        </h1>
        <Filters
          options={schools.map((s) => ({
            id: s.id,
            name: s.initials + " · " + s.name,
          }))}
          school={school}
          period={period}
          dates={periods.map((_, i) => label(i, i === period ? offset : 0))}
          apply={(school, p) =>
            change({ school, period: p, offset: p === period ? offset : 0 })
          }
        />
      </div>
      <Editions
        dates={dates}
        index={offset}
        caption={periods[period] + " · " + scope + " · Sample editions"}
        choose={(n) => change({ offset: n })}
      />
      <div className="chartHeading">
        <Tabs.List aria-label="Chart type">
          <Tabs.Trigger value="artist">Artists</Tabs.Trigger>
          <Tabs.Trigger value="song">Songs</Tabs.Trigger>
        </Tabs.List>
        <strong className="chartScope">
          {school ? (
            <MapPin size={15} aria-hidden />
          ) : (
            <Globe2 size={15} aria-hidden />
          )}
          {scope}
        </strong>
      </div>
      {["artist", "song"].map((kind) => (
        <Tabs.Content key={kind} value={kind}>
          {(kind === "song") === song && (
            <Board
              entries={entries}
              kind={kind}
              scope={scope}
              from={chartUrl(choice)}
            />
          )}
        </Tabs.Content>
      ))}
      <OfflineCharts
        snapshot={{
          path: chartUrl(choice),
          title:
            "Sample · " +
            periods[period] +
            (song ? " songs" : " artists") +
            " · " +
            scope +
            " · " +
            dates[offset],
          entries,
        }}
      />
    </Tabs.Root>
  );
}
