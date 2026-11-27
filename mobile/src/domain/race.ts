import type { components } from "../api/schema";
import { DIVISIONS, type Division } from "./dogs";
import { ordinal } from "./units";

type RunSummary = components["schemas"]["RunSummary"];
type RunOut = components["schemas"]["RunOut"];

export type Board = "overall" | Division | "senior";

/** The window end is exclusive, so the last open day is the day of `window_end - 1 s`. */
function lastDayText(windowEndIso: string): string {
  const last = new Date(Date.parse(windowEndIso) - 1000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).formatToParts(last);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("month")} ${get("day")}`;
}

export function raceWeekLabel(windowEndIso: string): string {
  return `Race week, open through ${lastDayText(windowEndIso)}`;
}

/** For a race that has closed: the same last day, in the past tense. */
export function raceEndedLabel(windowEndIso: string): string {
  return `Race week ended ${lastDayText(windowEndIso)}`;
}

/** "5K" for 5,000 m; a distance that is not whole kilometres keeps one decimal. */
export function distanceLabel(distanceM: number): string {
  const km = distanceM / 1000;
  return `${Number.isInteger(km) ? km : km.toFixed(1)}K`;
}

export function runFor(
  runs: RunSummary[],
  dogId: string,
  raceSlug: string,
): RunSummary | undefined {
  return runs.find((r) => r.dog_id === dogId && r.race_slug === raceSlug);
}

export function raceAction(run: RunSummary | undefined): {
  label: "Enter" | "Pick up the run" | "See the result";
  held: boolean;
} {
  if (!run) return { label: "Enter", held: false };
  if (run.status === "open") return { label: "Pick up the run", held: false };
  return { label: "See the result", held: run.status === "flagged" };
}

/** The dog's division first, senior moved forward only for a senior dog, then overall. */
export function boardOrder(division: Division, senior: boolean): Board[] {
  const others = DIVISIONS.filter((d) => d !== division);
  return senior
    ? [division, "senior", "overall", ...others]
    : [division, "overall", ...others, "senior"];
}

export function standingLine(rank: number, total: number, board: Board): string {
  return board === "overall"
    ? `${ordinal(rank)} of ${total} overall`
    : `${ordinal(rank)} of ${total} in ${board}`;
}

export function resultView(run: RunOut): "open" | "ranked" | "approved" | "held" | "rejected" {
  if (run.status === "open") return "open";
  if (run.status === "ranked") return run.flags.includes("approved") ? "approved" : "ranked";
  return run.flags.includes("rejected") ? "rejected" : "held";
}
