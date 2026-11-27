import { standingLine, type Board } from "./race";
import { metresToMilesText, ordinal } from "./units";

const FLAGS: Record<string, string> = {
  too_fast: "The average speed was faster than a dog can keep up over 5K.",
  teleport: "The track jumps further in a few seconds than anyone can run.",
  gap: "The track has a stretch of more than a minute with no GPS points.",
  too_short: "The track covers less than the full 5 km.",
  too_few_points: "There are too few GPS points to check the route.",
  "missing-selfie": "The run needs a photo at the start and at the finish.",
  approved: "Checked by a reviewer and counted.",
  rejected: "Checked by a reviewer and left out.",
};

/** Keys match TrackFlag in domain/tracks.py, FLAG_MISSING_SELFIE in races/service.py and the admin decision flags. */
export const FLAG_KEYS: readonly string[] = Object.keys(FLAGS);

export function flagCopy(flag: string): string {
  return Object.hasOwn(FLAGS, flag) ? (FLAGS[flag] as string) : "This run needs a closer look.";
}

// The server issues podium-<division|senior>-<1..3> and best-in-breed; there is no overall podium badge.
const PODIUM = /^podium-(toy|small|medium|large|giant|senior)-([1-3])$/;

export function badgeShort(badge: string, board: Board): string {
  if (badge === "best-in-breed") return "Best in breed";
  const m = PODIUM.exec(badge);
  if (!m) return badge;
  const place = ordinal(Number(m[2]));
  return m[1] === board ? place : `${place} ${m[1]}`;
}

export function badgeSentence(badge: string, breed: string): string {
  if (badge === "best-in-breed") return `Best in breed: ${breed}`;
  const m = PODIUM.exec(badge);
  if (!m) return badge;
  const place = ordinal(Number(m[2]));
  return m[1] === "senior" ? `${place} place, senior board` : `${place} place, ${m[1]} division`;
}

export type StandingItem = { text: string; icon: "medal" | "rosette" | null };

/**
 * "Where Biscuit stands": one line per board, division first, then badges in words. A podium
 * badge that says the same as a standing line ("2nd of 3 in medium" and "2nd place, medium
 * division") is merged into that line with the medal icon instead of being said twice.
 */
export function standingItems(
  standings: { board: Board; rank: number; total: number }[],
  badges: string[],
  breed: string,
): StandingItem[] {
  const merged = new Set<string>();
  const items: StandingItem[] = standings.map(({ board, rank, total }) => {
    const podium = badges.find((b) => {
      const m = PODIUM.exec(b);
      return m !== null && m[1] === board && Number(m[2]) === rank;
    });
    if (podium) merged.add(podium);
    return { text: standingLine(rank, total, board), icon: podium ? "medal" : null };
  });
  for (const b of badges) {
    if (merged.has(b)) continue;
    items.push({ text: badgeSentence(b, breed), icon: b === "best-in-breed" ? "rosette" : "medal" });
  }
  return items;
}

export function walkResultText(dogName: string, sentM: number, creditedM: number): string {
  if (creditedM <= 0) {
    return `${dogName} already has 10 miles for that day, so this one was not counted.`;
  }
  if (creditedM >= sentM) {
    return `Counted ${metresToMilesText(sentM)} miles for ${dogName}.`;
  }
  return `Counted ${metresToMilesText(creditedM)} of ${metresToMilesText(sentM)} miles. ${dogName} reached the 10 mile daily limit.`;
}

export function greeting(hour: number): "Good morning" | "Good afternoon" | "Good evening" {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const ITEMS: Record<string, string> = {
  medal: "Finisher medal",
  "collar-charm": "Collar charm",
  "framed-print": "Framed finish photo",
  "race-medal": "Race medal",
  "podium-print": "Podium print",
};

export function fulfilmentItemText(item: string): string {
  return Object.hasOwn(ITEMS, item) ? (ITEMS[item] as string) : item;
}

export function shareMessage(dogName: string, title: string, demoUrl: string): string {
  return `${dogName} finished the ${title}. Paw Medals ${demoUrl}`;
}
