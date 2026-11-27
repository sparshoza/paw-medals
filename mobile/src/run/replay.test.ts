import { chunk, rebase, replayBase, REPLAY_BATCH, REPLAY_INTERVAL_MS } from "./replay";
import { TRACKS, type TrackId } from "./tracks";

const good = TRACKS.good_5k.points;

describe("replayBase", () => {
  it("rounds a fractional started_at up to the next second, then adds one", () => {
    expect(replayBase("2026-11-27T14:00:00.123456+00:00")).toBe(Date.parse("2026-11-27T14:00:02Z"));
  });

  it("adds one second to a whole-second started_at", () => {
    expect(replayBase("2026-11-27T14:00:00+00:00")).toBe(Date.parse("2026-11-27T14:00:01Z"));
  });

  it("keeps the zone offset", () => {
    expect(replayBase("2026-11-27T09:00:00.5-05:00")).toBe(Date.parse("2026-11-27T14:00:02Z"));
  });
});

describe("rebase", () => {
  const base = replayBase("2026-11-27T14:00:00.123456+00:00");
  const out = rebase(good, base);

  it("keeps every point, starts at the base and keeps the 4 s spacing", () => {
    expect(out).toHaveLength(507);
    expect(Date.parse(out[0]!.t)).toBe(base);
    for (let i = 1; i < out.length; i++) {
      expect(Date.parse(out[i]!.t) - Date.parse(out[i - 1]!.t)).toBe(4000);
    }
  });

  it("leaves the coordinates untouched and sends zoned timestamps", () => {
    out.forEach((p, i) => {
      expect(p.lat).toBe(good[i]!.lat);
      expect(p.lon).toBe(good[i]!.lon);
      expect(p.t.endsWith("Z")).toBe(true);
    });
  });

  it("is deterministic, so a resend carries the same timestamps", () => {
    expect(rebase(good, base)).toEqual(out);
  });

  it("an empty track stays empty", () => {
    expect(rebase([], base)).toEqual([]);
  });
});

describe("chunk", () => {
  it("splits 507 points into 11 batches of 50, the last of 7", () => {
    const parts = chunk(good, REPLAY_BATCH);
    expect(parts).toHaveLength(11);
    expect(parts[10]).toHaveLength(7);
    expect(parts.flat()).toEqual(good);
  });

  it("uses the brief's pace", () => {
    expect(REPLAY_BATCH).toBe(50);
    expect(REPLAY_INTERVAL_MS).toBe(2500);
  });
});

describe("tracks", () => {
  const ids: TrackId[] = ["good_5k", "teleport", "too_fast", "gap", "short", "sparse"];

  it("has the six tracks with their titles", () => {
    expect(Object.keys(TRACKS).sort()).toEqual([...ids].sort());
    expect(TRACKS.good_5k.title).toBe("An honest 5K");
    expect(TRACKS.teleport.title).toBe("Skip ahead 140 m in four seconds");
    expect(TRACKS.too_fast.title).toBe("Ride a bike");
    expect(TRACKS.gap.title).toBe("Phone off for 90 seconds");
    expect(TRACKS.short.title).toBe("Stop at 3 km");
    expect(TRACKS.sparse.title).toBe("Only a point every 40 seconds");
    ids.forEach((id) => expect(TRACKS[id].note.length).toBeGreaterThan(0));
  });

  it("every track lasts under 2 hours, so a replay started in the window stays inside window end plus 2 h", () => {
    ids.forEach((id) => {
      const p = TRACKS[id].points;
      expect(Date.parse(p[p.length - 1]!.t) - Date.parse(p[0]!.t)).toBeLessThan(2 * 3600 * 1000);
    });
  });

  it("every track fits in one request for Skip to the finish", () => {
    ids.forEach((id) => expect(TRACKS[id].points.length).toBeLessThanOrEqual(5000));
  });
});
