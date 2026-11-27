import { runShortcut, SHORTCUT_MAX_REQUESTS, SHORTCUT_STEP_M, shortcutDates } from "./shortcut";

// Mirrors PERSONA_WALKS in src/paw_medals/sandbox/service.py as (days ago, metres).
const PERSONA_WALKS: [number, number][] = [
  [14, 6800], [13, 7400], [12, 7100], [11, 8200], [10, 6900], [9, 7600], [8, 7300],
  [7, 6700], [6, 7900], [5, 7000], [4, 7500], [3, 6600], [2, 7223], [1, 6200],
]; // prettier-ignore
const DAILY_CAP_M = 16093;
const TODAY = "2026-11-27";

function daysAgo(date: string): number {
  return Math.round(
    (Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000,
  );
}

describe("shortcutDates", () => {
  it("starts today, then 15 days ago, then yesterday backwards", () => {
    expect(shortcutDates("2026-11-27")).toEqual([
      "2026-11-27",
      "2026-11-12",
      "2026-11-26",
      "2026-11-25",
      "2026-11-24",
      "2026-11-23",
      "2026-11-22",
      "2026-11-21",
    ]);
    expect(shortcutDates("2026-11-27")).toHaveLength(SHORTCUT_MAX_REQUESTS);
  });

  it("crosses a year boundary", () => {
    expect(shortcutDates("2027-01-02")[1]).toBe("2026-12-18");
  });
});

describe("runShortcut", () => {
  it("test_persona_shortcut_takes_six_requests", async () => {
    const used = new Map<number, number>(PERSONA_WALKS);
    const posted: number[] = [];
    const postWalk = async (distanceM: number, walkedOn: string) => {
      posted.push(distanceM);
      const ago = daysAgo(walkedOn);
      const room = DAILY_CAP_M - (used.get(ago) ?? 0);
      const credited = Math.max(0, Math.min(distanceM, room));
      used.set(ago, (used.get(ago) ?? 0) + credited);
      return { credited_m: credited };
    };
    const requests = await runShortcut(60511, TODAY, postWalk);
    expect(requests).toBe(6);
    expect(posted.every((d) => d <= SHORTCUT_STEP_M)).toBe(true);
  });

  it("stops at the request cap when nothing is credited", async () => {
    const postWalk = jest.fn(async () => ({ credited_m: 0 }));
    expect(await runShortcut(60511, TODAY, postWalk)).toBe(SHORTCUT_MAX_REQUESTS);
    expect(postWalk).toHaveBeenCalledTimes(8);
  });

  it("makes no request when nothing remains", async () => {
    const postWalk = jest.fn(async () => ({ credited_m: 0 }));
    expect(await runShortcut(0, TODAY, postWalk)).toBe(0);
  });
});
