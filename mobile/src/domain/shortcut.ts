export const SHORTCUT_STEP_M = 12800;
export const SHORTCUT_MAX_REQUESTS = 8;

function shift(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

/**
 * UTC dates for the demo shortcut: today, then 15 days ago (the one day the seeded
 * persona has full room), then yesterday and backwards one day at a time.
 */
export function shortcutDates(todayUtc: string): string[] {
  const dates = [todayUtc, shift(todayUtc, 15)];
  for (let back = 1; dates.length < SHORTCUT_MAX_REQUESTS; back++) {
    dates.push(shift(todayUtc, back));
  }
  return dates;
}

/** Posts capped manual walks until nothing remains; returns the number of requests made. */
export async function runShortcut(
  remainingM: number,
  todayUtc: string,
  postWalk: (distanceM: number, walkedOn: string) => Promise<{ credited_m: number }>,
): Promise<number> {
  let remaining = remainingM;
  let requests = 0;
  for (const date of shortcutDates(todayUtc)) {
    if (remaining <= 0) break;
    const result = await postWalk(Math.min(remaining, SHORTCUT_STEP_M), date);
    requests += 1;
    remaining -= result.credited_m;
  }
  return requests;
}
