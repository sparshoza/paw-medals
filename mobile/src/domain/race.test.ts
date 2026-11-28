import type { components } from "../api/schema";
import { boardOrder, distanceLabel, raceAction, raceEndedLabel, raceWeekLabel, resultView, runFor, standingLine } from "./race";

type RunSummary = components["schemas"]["RunSummary"];
type RunOut = components["schemas"]["RunOut"];

const summary = (over: Partial<RunSummary>): RunSummary => ({
  id: "r1",
  race_slug: "dog-5k",
  race_title: "Dog 5K",
  dog_id: "d1",
  status: "open",
  started_at: "2026-11-27T10:00:00Z",
  finished_at: null,
  distance_m: null,
  elapsed_s: null,
  ...over,
});

const runOut = (over: Partial<RunOut>): RunOut => ({
  id: "r1",
  division: "medium",
  senior: false,
  started_at: "2026-11-27T10:00:00Z",
  status: "ranked",
  distance_m: 5000,
  elapsed_s: 2000,
  flags: [],
  ...over,
});

describe("raceWeekLabel", () => {
  it("shows the last open day in New York", () => {
    expect(raceWeekLabel("2026-12-04T05:00:00Z")).toBe("Race week, open through Thu Dec 3");
  });
});

describe("runFor and raceAction", () => {
  it("finds the run for a dog and race", () => {
    const runs = [summary({}), summary({ id: "r2", dog_id: "d2" })];
    expect(runFor(runs, "d2", "dog-5k")?.id).toBe("r2");
    expect(runFor(runs, "d2", "other")).toBeUndefined();
  });

  it("maps a run to an action", () => {
    expect(raceAction(undefined)).toEqual({ label: "Enter", held: false });
    expect(raceAction(summary({ status: "open" }))).toEqual({
      label: "Pick up the run",
      held: false,
    });
    expect(raceAction(summary({ status: "ranked" }))).toEqual({
      label: "See the result",
      held: false,
    });
    expect(raceAction(summary({ status: "flagged" }))).toEqual({
      label: "See the result",
      held: true,
    });
  });
});

describe("boardOrder", () => {
  const all = ["toy", "small", "medium", "large", "giant", "senior", "overall"];

  it("puts division, senior, overall first for a senior dog", () => {
    const order = boardOrder("small", true);
    expect(order.slice(0, 3)).toEqual(["small", "senior", "overall"]);
    expect([...order].sort()).toEqual([...all].sort());
  });

  it("puts division then overall for others, senior last", () => {
    const order = boardOrder("medium", false);
    expect(order.slice(0, 2)).toEqual(["medium", "overall"]);
    expect(order[order.length - 1]).toBe("senior");
    expect([...order].sort()).toEqual([...all].sort());
  });
});

describe("standingLine", () => {
  it("reads division first", () => {
    expect(standingLine(4, 9, "medium")).toBe("4th of 9 in medium");
    expect(standingLine(12, 38, "overall")).toBe("12th of 38 overall");
    expect(standingLine(1, 3, "senior")).toBe("1st of 3 in senior");
  });
});

describe("resultView", () => {
  it("maps status and flags", () => {
    expect(resultView(runOut({ status: "open" }))).toBe("open");
    expect(resultView(runOut({ status: "ranked" }))).toBe("ranked");
    expect(resultView(runOut({ status: "ranked", flags: ["too_fast", "approved"] }))).toBe(
      "approved",
    );
    expect(resultView(runOut({ status: "flagged", flags: ["teleport", "rejected"] }))).toBe(
      "rejected",
    );
    expect(resultView(runOut({ status: "flagged", flags: ["teleport"] }))).toBe("held");
  });
});

describe("race labels", () => {
  test("the ended label names the last open day", () => {
    expect(raceEndedLabel("2026-11-27T05:00:00Z")).toBe("Race week ended Thu Nov 26");
  });

  test("distance reads in kilometres", () => {
    expect(distanceLabel(5000)).toBe("5K");
    expect(distanceLabel(10500)).toBe("10.5K");
  });
});
