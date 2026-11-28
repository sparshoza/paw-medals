import type { Problem } from "./problem";

const GENERIC = "Something went wrong on our side. Try again.";

/** Copy for each problem type (brief section 9). `where` picks the photo variants. */
export function problemMessage(p: Problem, where?: "selfie" | "session"): string {
  switch (p.type) {
    case "invalid-token":
    case "session-expired":
      return "Your demo session ended. Start a fresh one.";
    case "rate-limited":
      return "Too many demo sessions from this network in the last hour. Try again later.";
    case "sandbox-limit":
      return where === "selfie"
        ? "This demo session has used its 20 photos. Start a fresh one to keep going."
        : "This demo session has used all its changes.";
    case "already-enrolled":
      return "That dog is already in this challenge.";
    case "already-entered":
      return "That dog has already run this race.";
    case "window-closed":
      return "This race closed while you were getting ready.";
    case "run-closed":
      return "This run has already finished.";
    case "out-of-window":
      return "Some GPS points fall outside the race week.";
    case "too-many-points":
      return "This run has sent all the GPS points the server accepts. Finish the run to save it.";
    case "no-active-session":
      return "This run or challenge is already finished.";
    case "too-large":
    case "unsupported-media":
    case "image-too-large":
      return "That photo could not be used. Take it again.";
    case "already-finished":
      return "This challenge is already finished.";
    case "bad-selfie":
      return "Take the finish photo again.";
    case "reward-unavailable":
      return "The finish photo could not be loaded, so the print is missing. The rest of the box is here.";
    case "not-found":
      return "That is not here any more.";
    case "validation-error":
    case "not-finished":
    case "not-ranked":
    case "not-flagged":
    case "no-time":
    case "already-shipped":
      return p.detail || GENERIC;
    default:
      return GENERIC;
  }
}
