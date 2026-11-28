import {
  badgeSentence,
  standingItems,
  FLAG_KEYS,
  badgeShort,
  flagCopy,
  fulfilmentItemText,
  greeting,
  shareMessage,
  walkResultText,
} from "./copy";

describe("flagCopy", () => {
  it("maps known flags", () => {
    expect(flagCopy("teleport")).toBe(
      "The track jumps further in a few seconds than anyone can run.",
    );
    expect(flagCopy("missing-selfie")).toBe(
      "The run needs a photo at the start and at the finish.",
    );
    expect(flagCopy("too_fast")).toBe(
      "The average speed was faster than a dog can keep up over 5K.",
    );
    expect(flagCopy("gap")).toBe(
      "The track has a stretch of more than a minute with no GPS points.",
    );
    expect(flagCopy("too_short")).toBe("The track covers less than the full 5 km.");
    expect(flagCopy("too_few_points")).toBe("There are too few GPS points to check the route.");
    expect(flagCopy("approved")).toBe("Checked by a reviewer and counted.");
    expect(flagCopy("rejected")).toBe("Checked by a reviewer and left out.");
  });

  it("has exactly the server flag keys", () => {
    expect([...FLAG_KEYS].sort()).toEqual(
      [
        "too_fast",
        "teleport",
        "gap",
        "too_short",
        "too_few_points",
        "missing-selfie",
        "approved",
        "rejected",
      ].sort(),
    );
  });

  it("falls back for unknown flags", () => {
    expect(flagCopy("x")).toBe("This run needs a closer look.");
  });
});

describe("badges", () => {
  it("shortens badges for rows", () => {
    expect(badgeShort("podium-small-2", "small")).toBe("2nd");
    expect(badgeShort("podium-small-2", "overall")).toBe("2nd small");
    expect(badgeShort("podium-senior-1", "overall")).toBe("1st senior");
    expect(badgeShort("best-in-breed", "overall")).toBe("Best in breed");
  });

  it("writes badges as sentences", () => {
    expect(badgeSentence("podium-small-2", "Dachshund")).toBe("2nd place, small division");
    expect(badgeSentence("podium-senior-1", "Dachshund")).toBe("1st place, senior board");
    expect(badgeSentence("best-in-breed", "Dachshund")).toBe("Best in breed: Dachshund");
  });
});

describe("walkResultText", () => {
  it("covers full, partial and zero credit", () => {
    expect(walkResultText("Biscuit", 5472, 5472)).toBe("Counted 3.4 miles for Biscuit.");
    expect(walkResultText("Biscuit", 5472, 3380)).toBe(
      "Counted 2.1 of 3.4 miles. Biscuit reached the 10 mile daily limit.",
    );
    expect(walkResultText("Biscuit", 5472, 0)).toBe(
      "Biscuit already has 10 miles for that day, so this one was not counted.",
    );
  });
});

describe("greeting", () => {
  it("follows the hour", () => {
    expect(greeting(9)).toBe("Good morning");
    expect(greeting(14)).toBe("Good afternoon");
    expect(greeting(20)).toBe("Good evening");
    expect(greeting(0)).toBe("Good morning");
  });
});

describe("fulfilment and share", () => {
  it("names items", () => {
    expect(fulfilmentItemText("medal")).toBe("Finisher medal");
    expect(fulfilmentItemText("collar-charm")).toBe("Collar charm");
    expect(fulfilmentItemText("framed-print")).toBe("Framed finish photo");
    expect(fulfilmentItemText("race-medal")).toBe("Race medal");
    expect(fulfilmentItemText("podium-print")).toBe("Podium print");
    expect(fulfilmentItemText("other")).toBe("other");
  });

  it("builds the share text", () => {
    expect(shareMessage("Biscuit", "Dog 5K", "https://demo.example")).toBe(
      "Biscuit finished the Dog 5K. Paw Medals https://demo.example",
    );
  });
});

describe("standingItems", () => {
  const standings = [
    { board: "medium" as const, rank: 2, total: 3 },
    { board: "overall" as const, rank: 4, total: 32 },
  ];

  test("a podium badge that repeats a standing line merges into it with the medal", () => {
    expect(standingItems(standings, ["podium-medium-2", "best-in-breed"], "Mixed breed")).toEqual([
      { text: "2nd of 3 in medium", icon: "medal" },
      { text: "4th of 32 overall", icon: null },
      { text: "Best in breed: Mixed breed", icon: "rosette" },
    ]);
  });

  test("standing lines carry no icon; a podium on another board stays its own line", () => {
    expect(standingItems(standings, ["podium-senior-1"], "Beagle")).toEqual([
      { text: "2nd of 3 in medium", icon: null },
      { text: "4th of 32 overall", icon: null },
      { text: "1st place, senior board", icon: "medal" },
    ]);
  });
});
