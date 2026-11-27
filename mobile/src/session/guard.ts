const GUARDED = new Set([
  "home",
  "race",
  "dog",
  "dogs",
  "challenges",
  "enrollments",
  "walks",
  "races",
  "runs",
  "desk",
]);

/** True for every route that needs a demo session; `/` and `/about` stay open. */
export function requiresSession(pathname: string): boolean {
  const first = pathname.split(/[?#]/)[0]?.split("/").filter(Boolean)[0];
  return first !== undefined && GUARDED.has(first);
}
