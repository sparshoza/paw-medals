/** Why a reward image is not there: the problem types the reward routes answer with. */
export type MissingImage = "not-found" | "reward-unavailable" | "not-ranked" | "not-finished";

export type AuthedImage = { uri: string } | { missing: MissingImage };

/** Maps a failed reward response to the reason it is missing; anything else is a real failure. */
export function missingFor(status: number, type: unknown): MissingImage | null {
  if (status === 404) return type === "reward-unavailable" ? "reward-unavailable" : "not-found";
  if (status === 409 && (type === "not-ranked" || type === "not-finished")) return type;
  return null;
}

/** A failed image request that is not a "missing" answer: carries the status and the problem type. */
export class ImageRequestError extends Error {
  readonly status: number;
  readonly problemType: string | null;
  /** The bearer token the request was sent with, for the stale-401 guard. */
  readonly token: string;
  constructor(status: number, problemType: unknown, token: string) {
    super(`Image request failed with status ${status}`);
    this.name = "ImageRequestError";
    this.status = status;
    this.problemType = typeof problemType === "string" ? problemType : null;
    this.token = token;
  }
}

/** True when the error says the session is over (same types the API client ends the session on). */
export function endsSession(e: unknown): e is ImageRequestError {
  return (
    e instanceof ImageRequestError &&
    e.status === 401 &&
    (e.problemType === "invalid-token" || e.problemType === "session-expired")
  );
}
