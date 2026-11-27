import { problemMessage } from "./messages";
import type { Problem } from "./problem";

const p = (type: string, detail = "server detail"): Problem => ({
  type,
  title: "t",
  status: 400,
  detail,
});

const GENERIC = "Something went wrong on our side. Try again.";

describe("problemMessage", () => {
  test("rate-limited", () => {
    expect(problemMessage(p("rate-limited"))).toBe(
      "Too many demo sessions from this network in the last hour. Try again later.",
    );
  });

  test("sandbox-limit has a selfie variant", () => {
    expect(problemMessage(p("sandbox-limit"), "selfie")).toBe(
      "This demo session has used its 20 photos. Start a fresh one to keep going.",
    );
    expect(problemMessage(p("sandbox-limit"))).toBe("This demo session has used all its changes.");
  });

  test("session endings", () => {
    for (const type of ["invalid-token", "session-expired"]) {
      expect(problemMessage(p(type))).toBe("Your demo session ended. Start a fresh one.");
    }
  });

  test("unknown types and network failures fall back", () => {
    expect(problemMessage(p("something-new"))).toBe(GENERIC);
    expect(problemMessage(p("network"))).toBe(GENERIC);
    for (const type of ["internal-error", "unavailable"]) {
      expect(problemMessage(p(type))).toBe(GENERIC);
    }
  });

  test("points and photo limits (too-many-points, too-large, unsupported-media)", () => {
    expect(problemMessage(p("too-many-points"))).toBe(
      "This run has sent all the GPS points the server accepts. Finish the run to save it.",
    );
    for (const type of ["too-large", "unsupported-media", "image-too-large"]) {
      expect(problemMessage(p(type), "selfie")).toBe("That photo could not be used. Take it again.");
    }
  });

  test("table rows with fixed copy", () => {
    expect(problemMessage(p("already-entered"))).toBe("That dog has already run this race.");
    expect(problemMessage(p("window-closed"))).toBe("This race closed while you were getting ready.");
    expect(problemMessage(p("no-active-session"))).toBe(
      "This run or challenge is already finished.",
    );
    expect(problemMessage(p("not-found"))).toBe("That is not here any more.");
    expect(problemMessage(p("bad-selfie"))).toBe("Take the finish photo again.");
  });

  test("detail-driven rows show the server detail", () => {
    for (const type of [
      "validation-error",
      "not-flagged",
      "no-time",
      "already-shipped",
      "not-finished",
      "not-ranked",
    ]) {
      expect(problemMessage(p(type, "Pick a breed from the list."))).toBe(
        "Pick a breed from the list.",
      );
    }
  });
});
