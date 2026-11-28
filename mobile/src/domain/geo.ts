export type GeoPoint = { t: string; lat: number; lon: number };
type LatLon = { lat: number; lon: number };

export const EARTH_RADIUS_M = 6371008.8;
const RAD = Math.PI / 180;
const M_PER_DEG = EARTH_RADIUS_M * RAD;

export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function trackDistanceM(points: LatLon[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineM(points[i - 1] as LatLon, points[i] as LatLon);
  }
  return total;
}

const DEFAULT_ORIGIN: LatLon = { lat: 51.5, lon: -0.12 };

/**
 * Moves a track to `origin`, keeping its shape: each point becomes its metres east and
 * north of `anchor`, re-projected from `origin`. The anchor is explicit (normally the
 * first point of the whole track) so batches sent separately stay continuous.
 */
export function reanchor(
  points: GeoPoint[],
  anchor: LatLon,
  origin: LatLon = DEFAULT_ORIGIN,
): GeoPoint[] {
  const anchorCos = Math.cos(anchor.lat * RAD);
  const originCos = Math.cos(origin.lat * RAD);
  return points.map((p) => {
    const east = (p.lon - anchor.lon) * anchorCos * M_PER_DEG;
    const north = (p.lat - anchor.lat) * M_PER_DEG;
    return {
      t: p.t,
      lat: origin.lat + north / M_PER_DEG,
      lon: origin.lon + east / (M_PER_DEG * originCos),
    };
  });
}

/**
 * Every nth point, first and last kept, never more than `max`. For drawing only: never
 * apply it to points sent to the server, which validates the full track.
 */
export function simplify<T>(points: T[], max = 240): T[] {
  if (points.length <= max) return points.slice();
  const cap = Math.max(2, max);
  const step = Math.ceil(points.length / (cap - 1));
  const out: T[] = [];
  for (let i = 0; i < points.length; i += step) out.push(points[i] as T);
  const last = points[points.length - 1] as T;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** Local equirectangular fit: aspect preserved, centred, north up. */
export function fitToView(
  points: LatLon[],
  view: { w: number; h: number; pad: number; minSpanM: number },
): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length;
  const lon0 = points.reduce((s, p) => s + p.lon, 0) / points.length;
  const cos = Math.cos(lat0 * RAD);
  const metres = points.map((p) => ({
    e: (p.lon - lon0) * cos * M_PER_DEG,
    n: (p.lat - lat0) * M_PER_DEG,
  }));
  const es = metres.map((m) => m.e);
  const ns = metres.map((m) => m.n);
  const minE = Math.min(...es);
  const maxE = Math.max(...es);
  const minN = Math.min(...ns);
  const maxN = Math.max(...ns);
  const spanE = Math.max(maxE - minE, view.minSpanM);
  const spanN = Math.max(maxN - minN, view.minSpanM);
  const scale = Math.min((view.w - 2 * view.pad) / spanE, (view.h - 2 * view.pad) / spanN);
  const cE = (minE + maxE) / 2;
  const cN = (minN + maxN) / 2;
  return metres.map((m) => ({
    x: view.w / 2 + (m.e - cE) * scale,
    y: view.h / 2 - (m.n - cN) * scale,
  }));
}
