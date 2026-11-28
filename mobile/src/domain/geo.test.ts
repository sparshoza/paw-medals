import good5k from "../data/tracks/good_5k.json";
import { fitToView, haversineM, reanchor, simplify, trackDistanceM, type GeoPoint } from "./geo";

const points: GeoPoint[] = good5k.points;

function maxSegmentSpeed(track: GeoPoint[]): number {
  let max = 0;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1]!;
    const b = track[i]!;
    const dt = (Date.parse(b.t) - Date.parse(a.t)) / 1000;
    if (dt > 0) max = Math.max(max, haversineM(a, b) / dt);
  }
  return max;
}

describe("haversineM", () => {
  it("measures 0.01 degrees of latitude", () => {
    const d = haversineM({ lat: 51.5, lon: 0 }, { lat: 51.51, lon: 0 });
    expect(Math.abs(d - 1111.9)).toBeLessThan(1);
  });
});

describe("trackDistanceM", () => {
  it("sums the good 5K track", () => {
    const d = trackDistanceM(points);
    expect(Math.abs(d - 5051) / 5051).toBeLessThan(0.01);
  });
  it("is zero for fewer than two points", () => {
    expect(trackDistanceM([])).toBe(0);
    expect(trackDistanceM(points.slice(0, 1))).toBe(0);
  });
});

describe("reanchor", () => {
  const moved: GeoPoint[] = points.map((p) => ({
    t: p.t,
    lat: p.lat - 10.8,
    lon: p.lon + 74.1,
  }));
  const anchor = { lat: moved[0]!.lat, lon: moved[0]!.lon };

  it("keeps distance, speed and timestamps, and starts at the origin", () => {
    const out = reanchor(moved, anchor);
    expect(out[0]).toEqual({ t: moved[0]!.t, lat: 51.5, lon: -0.12 });
    const d0 = trackDistanceM(moved);
    expect(Math.abs(trackDistanceM(out) - d0) / d0).toBeLessThan(0.005);
    const s0 = maxSegmentSpeed(moved);
    expect(Math.abs(maxSegmentSpeed(out) - s0) / s0).toBeLessThan(0.005);
    expect(out.map((p) => p.t)).toEqual(moved.map((p) => p.t));
  });

  it("is continuous across batches that share an anchor", () => {
    const whole = reanchor(moved, anchor);
    const split = [
      ...reanchor(moved.slice(0, 200), anchor),
      ...reanchor(moved.slice(200), anchor),
    ];
    expect(split).toEqual(whole);
  });

  it("honours a custom origin", () => {
    const out = reanchor(moved, anchor, { lat: 40, lon: -3 });
    expect(out[0]).toEqual({ t: moved[0]!.t, lat: 40, lon: -3 });
  });
});

describe("simplify", () => {
  const many = Array.from({ length: 507 }, (_, i) => ({ i }));

  it("keeps first and last and caps the count", () => {
    const out = simplify(many);
    expect(out[0]).toBe(many[0]);
    expect(out[out.length - 1]).toBe(many[506]);
    expect(out.length).toBeLessThanOrEqual(240);
    expect(out.length).toBeGreaterThan(100);
  });

  it("returns short inputs unchanged", () => {
    expect(simplify(many.slice(0, 10))).toEqual(many.slice(0, 10));
    expect(simplify([])).toEqual([]);
  });

  it.each([241, 479, 480, 481, 1000])("never exceeds the cap for %d points", (n) => {
    const arr = Array.from({ length: n }, (_, i) => i);
    const out = simplify(arr);
    expect(out.length).toBeLessThanOrEqual(240);
    expect(out[0]).toBe(0);
    expect(out[out.length - 1]).toBe(n - 1);
  });
});

describe("fitToView", () => {
  const view = { w: 100, h: 100, pad: 10, minSpanM: 300 };

  it("keeps a tiny track near the centre", () => {
    const dLon = 10 / (111194.9 * Math.cos((51.5 * Math.PI) / 180));
    const out = fitToView(
      [
        { lat: 51.5, lon: -0.12 },
        { lat: 51.5, lon: -0.12 + dLon },
      ],
      view,
    );
    expect(out).toHaveLength(2);
    for (const p of out) {
      expect(Math.hypot(p.x - 50, p.y - 50)).toBeLessThan(2);
    }
  });

  it("preserves aspect, puts north up and stays inside the padding", () => {
    const out = fitToView(
      [
        { lat: 51.5, lon: -0.12 },
        { lat: 51.51, lon: -0.12 },
      ],
      { w: 200, h: 100, pad: 10, minSpanM: 100 },
    );
    expect(out[0]!.y).toBeGreaterThan(out[1]!.y);
    expect(out[0]!.x).toBeCloseTo(100);
    expect(out[0]!.y).toBeCloseTo(90);
    expect(out[1]!.y).toBeCloseTo(10);
  });

  it("returns nothing for no points", () => {
    expect(fitToView([], view)).toEqual([]);
  });
});
