/**
 * Screen titles by route pattern. They are what native announces on a route change and what
 * the stub screens show until their task writes the real screen. Real screens keep the same
 * words in their own h1 so the announcement matches the heading.
 */
export const ROUTE_TITLES = {
  "/": "Paw Medals",
  "/about": "About this demo",
  "/home": "Home",
  "/race": "Race",
  "/dog": "Dog",
  "/dogs/new": "Add a dog",
  "/dogs/[dogId]/edit": "Edit a dog",
  "/challenges": "Pick a challenge",
  "/enrollments/[enrollmentId]": "Stamp card",
  "/enrollments/[enrollmentId]/finish": "Finish the challenge",
  "/enrollments/[enrollmentId]/reward": "Reward box",
  "/walks/new": "Add a walk",
  "/walks/track": "Tracked walk",
  "/races/[slug]": "Race details",
  "/races/[slug]/enter": "Enter the race",
  "/runs/[runId]/selfie": "Selfie",
  "/runs/[runId]/live": "Live run",
  "/runs/[runId]/result": "Run result",
  "/desk": "Review desk",
} as const;

export type RoutePattern = keyof typeof ROUTE_TITLES;

const compiled = (Object.entries(ROUTE_TITLES) as [RoutePattern, string][]).map(([pattern, title]) => ({
  title,
  re: new RegExp(`^${pattern.replace(/\[[^\]]+\]/g, "[^/]+")}$`),
}));

/** The title for a concrete pathname, or null for one the app does not know. */
export function routeTitle(pathname: string): string | null {
  const clean = pathname.split(/[?#]/)[0] ?? "";
  const path = clean.length > 1 ? clean.replace(/\/+$/, "") : clean;
  return compiled.find((c) => c.re.test(path))?.title ?? null;
}
