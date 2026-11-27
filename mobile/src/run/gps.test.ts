import { FINISH_GATE_M, heartbeat, keepFix, shouldFlush, SIGNAL_LOST_MS, startedAtMs, type Fix } from "./gps";

const START = Date.parse("2026-11-28T14:00:00Z");
const fix = (dt: number, accuracy: number | null = 5): Fix => ({
  t: START + dt,
  lat: 51.5,
  lon: -0.12,
  accuracy,
});

describe("keepFix", () => {
  it("drops a fix with accuracy worse than 50 m", () => {
    expect(keepFix(fix(10000, 60), null, START)).toBe(false);
    expect(keepFix(fix(10000, 50), null, START)).toBe(true);
    expect(keepFix(fix(10000, null), null, START)).toBe(true);
  });

  it("keeps at most one fix every 3 s", () => {
    const last = fix(10000);
    expect(keepFix(fix(11000), last, START)).toBe(false);
    expect(keepFix(fix(13000), last, START)).toBe(true);
  });

  it("drops a fix from before the run started", () => {
    expect(keepFix(fix(-1), null, START)).toBe(false);
    expect(keepFix(fix(0), null, START)).toBe(true);
  });
});

describe("startedAtMs", () => {
  it("rounds a fractional started_at up so a fix in the same millisecond is not early", () => {
    expect(startedAtMs("2026-11-28T14:00:00.000400+00:00")).toBe(START + 1);
    expect(startedAtMs("2026-11-28T14:00:00+00:00")).toBe(START);
  });
});

describe("heartbeat", () => {
  const last = fix(5000);
  it("is null before 30 s since the last real fix", () => {
    expect(heartbeat(last, 29999, last.t)).toBeNull();
  });

  it("repeats the last fix, stamped on the fix clock plus monotonic time", () => {
    expect(heartbeat(last, 30000, last.t)).toEqual({ ...last, t: last.t + 30000 });
  });

  it("waits 30 s after the previous heartbeat", () => {
    expect(heartbeat(last, 45000, last.t + 30000)).toBeNull();
    expect(heartbeat(last, 60000, last.t + 30000)).toEqual({ ...last, t: last.t + 60000 });
  });

  it("stops 2 minutes after the last real fix", () => {
    expect(heartbeat(last, 120000, last.t + 90000)).toEqual({ ...last, t: last.t + 120000 });
    expect(heartbeat(last, 150000, last.t + 120000)).toBeNull();
  });
});

describe("shouldFlush", () => {
  it("flushes at 20 buffered points or 30 s", () => {
    expect(shouldFlush(20, 0)).toBe(true);
    expect(shouldFlush(1, 30000)).toBe(true);
    expect(shouldFlush(19, 29999)).toBe(false);
  });

  it("never flushes an empty buffer", () => {
    expect(shouldFlush(0, 60000)).toBe(false);
  });
});

it("uses the brief's thresholds", () => {
  expect(FINISH_GATE_M).toBe(5030);
  expect(SIGNAL_LOST_MS).toBe(20000);
});
