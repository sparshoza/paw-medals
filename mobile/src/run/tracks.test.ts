import { TRACKS, type TrackId } from "./tracks";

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
