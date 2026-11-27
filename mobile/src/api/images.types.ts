/** Why a reward image is not there: the problem types the reward routes answer with. */
export type MissingImage = "not-found" | "reward-unavailable" | "not-ranked" | "not-finished";

export type AuthedImage = { uri: string } | { missing: MissingImage };

/** Maps a failed reward response to the reason it is missing; anything else is a real failure. */
export function missingFor(status: number, type: unknown): MissingImage | null {
  if (status === 404) return type === "reward-unavailable" ? "reward-unavailable" : "not-found";
  if (status === 409 && (type === "not-ranked" || type === "not-finished")) return type;
  return null;
}
