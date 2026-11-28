export type Fix = { t: number; lat: number; lon: number; accuracy: number | null };

export const FINISH_GATE_M = 5030;
export const SIGNAL_LOST_MS = 20000;
export const MAX_ACCURACY_M = 50;
export const MIN_FIX_SPACING_MS = 3000;
export const HEARTBEAT_MS = 30000;
export const HEARTBEAT_MAX_MS = 120000;
export const FLUSH_POINTS = 20;
export const FLUSH_MS = 30000;

const FRACTION = /\.(\d+)/;

/**
 * `started_at` as epoch ms, rounded up to the next millisecond. The server compares with
 * microseconds, so a fix in the same millisecond as a fractional start would be early.
 */
export function startedAtMs(startedAtIso: string): number {
  const fraction = FRACTION.exec(startedAtIso)?.[1] ?? "";
  const whole = Date.parse(startedAtIso.replace(FRACTION, ""));
  const ms = Number(fraction.slice(0, 3).padEnd(3, "0"));
  const rest = /[1-9]/.test(fraction.slice(3)) ? 1 : 0;
  return whole + ms + rest;
}

/** Keep a fix only if it is accurate enough, after the start and 3 s after the last kept one. */
export function keepFix(fix: Fix, last: Fix | null, startedAt: number): boolean {
  if (fix.accuracy !== null && fix.accuracy > MAX_ACCURACY_M) return false;
  if (fix.t < startedAt) return false;
  if (last && fix.t - last.t < MIN_FIX_SPACING_MS) return false;
  return true;
}

/**
 * The last real fix again, for a phone that stops reporting while the dog stands still.
 * `sinceFixMs` is monotonic time since that fix arrived, so the point is stamped on the fix
 * clock (`last.t + sinceFixMs`), never the wall clock. One every 30 s, and only for 2 minutes
 * after the last real fix: a longer silence is a real gap and must reach the server as one.
 */
export function heartbeat(last: Fix, sinceFixMs: number, lastPointT: number): Fix | null {
  if (sinceFixMs < HEARTBEAT_MS || sinceFixMs > HEARTBEAT_MAX_MS) return null;
  const t = last.t + sinceFixMs;
  if (t - lastPointT < HEARTBEAT_MS) return null;
  return { ...last, t };
}

export function shouldFlush(buffered: number, msSinceFlush: number): boolean {
  if (buffered <= 0) return false;
  return buffered >= FLUSH_POINTS || msSinceFlush >= FLUSH_MS;
}
