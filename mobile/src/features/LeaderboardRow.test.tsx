import { render, screen } from "@testing-library/react-native";
import type { components } from "../api/schema";
import { LeaderboardRow, rowLabel } from "./LeaderboardRow";

type Entry = components["schemas"]["LeaderboardEntry"];

const entry = (over: Partial<Entry> = {}): Entry => ({
  rank: 4,
  run_id: "99999999-9999-4999-8999-999999999999",
  dog_name: "Biscuit",
  breed: "Mixed breed",
  elapsed_s: 2024,
  mine: true,
  badges: ["best-in-breed"],
  ...over,
});

describe("rowLabel", () => {
  test("reads the row as one sentence", () => {
    expect(rowLabel(entry(), "medium")).toBe(
      "4th. Biscuit, Mixed breed. 33 minutes 44 seconds. Your dog. Best in breed.",
    );
  });

  test("a row that is not mine has no ownership sentence and podium badges read in words", () => {
    expect(rowLabel(entry({ mine: false, badges: ["podium-small-2"] }), "overall")).toBe(
      "4th. Biscuit, Mixed breed. 33 minutes 44 seconds. 2nd place, small division.",
    );
  });
});

describe("LeaderboardRow", () => {
  test("a mine row carries the label and the Yours tag", async () => {
    await render(<LeaderboardRow entry={entry()} board="medium" />);
    expect(screen.getByLabelText(rowLabel(entry(), "medium"))).toBeOnTheScreen();
    expect(screen.getByText("Yours")).toBeOnTheScreen();
    expect(screen.getByTestId("icon-paw", { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText("4")).toBeOnTheScreen();
    expect(screen.getByText("33:44")).toBeOnTheScreen();
  });

  test("a row that is not mine has no Yours tag", async () => {
    await render(<LeaderboardRow entry={entry({ mine: false })} board="medium" />);
    expect(screen.queryByText("Yours")).toBeNull();
  });

  test("three badges show two plus a +1", async () => {
    await render(
      <LeaderboardRow
        entry={entry({ badges: ["podium-small-1", "best-in-breed", "podium-senior-2"] })}
        board="overall"
      />,
    );
    expect(screen.getByText("1st small")).toBeOnTheScreen();
    expect(screen.getByText("Best in breed")).toBeOnTheScreen();
    expect(screen.queryByText("2nd senior")).toBeNull();
    expect(screen.getByText("+1")).toBeOnTheScreen();
  });

  test("on its own division board a podium badge is just the place", async () => {
    await render(<LeaderboardRow entry={entry({ badges: ["podium-medium-3"] })} board="medium" />);
    expect(screen.getByText("3rd")).toBeOnTheScreen();
  });

  test("the breed clamps at two lines and the dog name never truncates", async () => {
    await render(<LeaderboardRow entry={entry()} board="medium" />);
    expect(screen.getByText("Mixed breed").props.numberOfLines).toBe(2);
    expect(screen.getByText("Biscuit").props.numberOfLines).toBeUndefined();
  });
});
