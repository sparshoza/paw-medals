import type { GeoPoint } from "../domain/geo";

export const REPLAY_BATCH = 50;
export const REPLAY_INTERVAL_MS = 2500;

const FRACTION = /\.(\d+)/;

/**
 * The first replayed timestamp, as epoch ms: `started_at` rounded up to the next whole second,
 * plus one second. The fraction is stripped before parsing because `started_at` carries
 * microseconds, which JavaScript dates do not parse reliably.
 */
export function replayBase(startedAtIso: string): number {
  const fraction = FRACTION.exec(startedAtIso)?.[1] ?? "";
  const whole = Date.parse(startedAtIso.replace(FRACTION, ""));
  const roundUp = /[1-9]/.test(fraction) ? 1000 : 0;
  return whole + roundUp + 1000;
}

/** Moves a track so its first point is at `baseMs`, keeping the original spacing and coordinates. */
export function rebase(points: GeoPoint[], baseMs: number): GeoPoint[] {
  const first = points[0];
  if (!first) return [];
  const t0 = Date.parse(first.t);
  return points.map((p) => ({
    t: new Date(baseMs + (Date.parse(p.t) - t0)).toISOString(),
    lat: p.lat,
    lon: p.lon,
  }));
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
