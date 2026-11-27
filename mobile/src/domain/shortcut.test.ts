import { runShortcut, SHORTCUT_MAX_REQUESTS, SHORTCUT_STEP_M, shortcutDates } from "./shortcut";

// Mirrors PERSONA_WALKS in src/paw_medals/sandbox/service.py as (days ago, metres).
const PERSONA_WALKS: [number, number][] = [
  [14, 6800], [13, 7400], [12, 7100], [11, 8200], [10, 6900], [9, 7600], [8, 7300],
  [7, 6700], [6, 7900], [5, 7000], [4, 7500], [3, 6600], [2, 7223], [1, 6200],
]; // prettier-ignore
const DAILY_CAP_M = 16093;
const TODAY = "2026-11-27";
// The seeded persona enrollment is created 15 days before today.
const PERSONA_CREATED = "2026-11-12T10:00:00Z";

function daysAgo(date: string): number {
  return Math.round(
    (Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86400000,
  );
}

describe("shortcutDates", () => {
  it("starts today, then 15 days ago, then yesterday backwards", () => {
    expect(shortcutDates("2026-11-27", PERSONA_CREATED)).toEqual([
      "2026-11-27",
      "2026-11-12",
      "2026-11-26",
      "2026-11-25",
      "2026-11-24",
      "2026-11-23",
      "2026-11-22",
      "2026-11-21",
    ]);
    expect(shortcutDates("2026-11-27", PERSONA_CREATED)).toHaveLength(SHORTCUT_MAX_REQUESTS);
  });

  it("crosses a year boundary", () => {
    expect(shortcutDates("2027-01-02", "2026-12-01T00:00:00Z")[1]).toBe("2026-12-18");
  });

  it("clamps to the enrollment created date minus one day", () => {
    // Created 2026-11-24 UTC: dates before 2026-11-23 are not credited.
    expect(shortcutDates(TODAY, "2026-11-24T08:00:00Z")).toEqual([
      "2026-11-27",
      "2026-11-26",
      "2026-11-25",
      "2026-11-24",
      "2026-11-23",
    ]);
  });
});

describe("runShortcut", () => {
  const base = {
    remainingM: 60511,
    todayUtc: TODAY,
    enrollmentCreatedAt: PERSONA_CREATED,
    isPersonaEnrollment: true,
  };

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
    const result = await runShortcut({ ...base, postWalk });
    expect(result).toEqual({ status: "done", requests: 6 });
    expect(posted.every((d) => d <= SHORTCUT_STEP_M)).toBe(true);
  });

  it("stops at the request cap when nothing is credited", async () => {
    const postWalk = jest.fn(async () => ({ credited_m: 0 }));
    const result = await runShortcut({ ...base, postWalk });
    expect(result).toEqual({ status: "done", requests: SHORTCUT_MAX_REQUESTS });
    expect(postWalk).toHaveBeenCalledTimes(8);
  });

  it("makes no request when nothing remains", async () => {
    const postWalk = jest.fn(async () => ({ credited_m: 0 }));
    expect(await runShortcut({ ...base, remainingM: 0, postWalk })).toEqual({
      status: "done",
      requests: 0,
    });
    expect(postWalk).not.toHaveBeenCalled();
  });

  it("refuses an enrollment that is not the persona's", async () => {
    const postWalk = jest.fn(async () => ({ credited_m: 0 }));
    const result = await runShortcut({ ...base, isPersonaEnrollment: false, postWalk });
    expect(result).toEqual({ status: "not-available", reason: "not-persona", requests: 0 });
    expect(postWalk).not.toHaveBeenCalled();
  });

  it("refuses a fresh enrollment that cannot absorb the distance", async () => {
    const postWalk = jest.fn(async () => ({ credited_m: 0 }));
    const result = await runShortcut({
      ...base,
      enrollmentCreatedAt: "2026-11-27T09:00:00Z",
      postWalk,
    });
    expect(result).toEqual({ status: "not-available", reason: "no-room", requests: 0 });
    expect(postWalk).not.toHaveBeenCalled();
  });

  it("returns a partial result when a post fails", async () => {
    const boom = new Error("network");
    const postWalk = jest
      .fn<Promise<{ credited_m: number }>, [number, string]>()
      .mockResolvedValueOnce({ credited_m: 12800 })
      .mockRejectedValueOnce(boom);
    const result = await runShortcut({ ...base, postWalk });
    expect(result).toEqual({ status: "partial", requests: 2, error: boom });
  });
});
