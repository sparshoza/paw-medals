const METRES_PER_MILE = 1609.344;

export function metresToMilesText(m: number): string {
  return (m / METRES_PER_MILE).toFixed(1);
}

export function milesToMetres(mi: number): number {
  return Math.round(mi * METRES_PER_MILE);
}

export function kmText(m: number): string {
  return (m / 1000).toFixed(1);
}

function parts(s: number): { h: number; m: number; s: number } {
  const total = Math.max(0, Math.round(s));
  return { h: Math.floor(total / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}

const two = (n: number) => String(n).padStart(2, "0");

export function durationText(s: number): string {
  const p = parts(s);
  return p.h > 0 ? `${p.h}:${two(p.m)}:${two(p.s)}` : `${p.m}:${two(p.s)}`;
}

export function spokenDuration(s: number): string {
  const p = parts(s);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const out: string[] = [];
  if (p.h > 0) out.push(unit(p.h, "hour"));
  if (p.m > 0) out.push(unit(p.m, "minute"));
  if (p.s > 0 || out.length === 0) out.push(unit(p.s, "second"));
  return out.join(" ");
}

/**
 * Pace per km and per mile. The per-mile value is derived from the rounded per-km
 * seconds (2024 s over 5 km is 405 s per km, so 652 s per mile), not from elapsed
 * directly, so the two numbers shown side by side always agree. With no distance both
 * are empty strings and callers hide the pace.
 */
export function paceText(elapsedS: number, metres: number): { perKm: string; perMi: string } {
  if (!(metres > 0) || !Number.isFinite(elapsedS)) return { perKm: "", perMi: "" };
  const perKmS = Math.round(elapsedS / (metres / 1000));
  const perMiS = Math.round(perKmS * (METRES_PER_MILE / 1000));
  return { perKm: durationText(perKmS), perMi: durationText(perMiS) };
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** The device's local calendar date as YYYY-MM-DD (not the UTC date). */
export function localToday(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
