/**
 * Below the server's single-manual-walk flag threshold (FLAG_SINGLE_MANUAL_M = 12875 in
 * domain/challenges.py), so no shortcut walk is held for review.
 */
export const SHORTCUT_STEP_M = 12800;
export const SHORTCUT_MAX_REQUESTS = 8;
/** The daily credit cap, 10 miles. */
export const DAILY_CAP_M = 16093;

function shift(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

/**
 * Candidate UTC dates for the demo shortcut: today, then 15 days ago (a day the seeded
 * persona has full room), then yesterday and backwards one day at a time. The server only
 * credits walks dated on or after the enrollment's UTC created date minus one day, so
 * earlier dates are dropped.
 */
export function shortcutDates(todayUtc: string, enrollmentCreatedAt: string): string[] {
  const earliest = shift(new Date(enrollmentCreatedAt).toISOString().slice(0, 10), 1);
  const dates = [todayUtc, shift(todayUtc, 15)];
  for (let back = 1; dates.length < SHORTCUT_MAX_REQUESTS; back++) {
    dates.push(shift(todayUtc, back));
  }
  return dates.filter((d) => d >= earliest);
}

export type ShortcutResult =
  | { status: "not-available"; reason: "not-persona" | "no-room"; requests: 0 }
  | { status: "done" | "partial"; requests: number; error?: unknown };

export type ShortcutOptions = {
  remainingM: number;
  todayUtc: string;
  enrollmentCreatedAt: string;
  /** True only for the seeded persona enrollment. */
  isPersonaEnrollment: boolean;
  postWalk: (distanceM: number, walkedOn: string) => Promise<{ credited_m: number }>;
};

/**
 * Posts capped manual walks until nothing remains. Refuses, with no requests, for any
 * enrollment other than the persona's, or when the allowed dates cannot hold the
 * remaining distance under the daily cap. A failed post ends the loop with a partial result.
 */
export async function runShortcut(opts: ShortcutOptions): Promise<ShortcutResult> {
  if (!opts.isPersonaEnrollment) {
    return { status: "not-available", reason: "not-persona", requests: 0 };
  }
  const dates = shortcutDates(opts.todayUtc, opts.enrollmentCreatedAt);
  if (opts.remainingM > dates.length * DAILY_CAP_M) {
    return { status: "not-available", reason: "no-room", requests: 0 };
  }
  let remaining = opts.remainingM;
  let requests = 0;
  for (const date of dates) {
    if (remaining <= 0) break;
    requests += 1;
    try {
      const result = await opts.postWalk(Math.min(remaining, SHORTCUT_STEP_M), date);
      remaining -= result.credited_m;
    } catch (error) {
      return { status: "partial", requests, error };
    }
  }
  return { status: "done", requests };
}
