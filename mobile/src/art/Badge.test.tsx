import { render, screen } from "@testing-library/react-native";
import { ownerProp } from "../../test/webProps";
import { Badge, type BadgeKind } from "./Badge";
import { DRAWINGS } from "./drawings";

const KINDS: BadgeKind[] = ["medal", "charm", "podium-1", "podium-2", "podium-3", "best-in-breed"];

describe("Badge", () => {
  test.each(KINDS)("%s renders its own drawing, hidden from assistive tech", async (kind) => {
    await render(<Badge kind={kind} size={32} />);
    const el = screen.getByTestId(`badge-${kind}`, { hidden: true });
    expect(ownerProp(el, "xml")).toBe(DRAWINGS[`rewards/${kind}`]);
    expect(screen.queryByRole("image")).toBeNull();
  });

  test.each(KINDS)("%s on navy selects the on-navy drawing", async (kind) => {
    await render(<Badge kind={kind} size={32} onNavy />);
    const el = screen.getByTestId(`badge-${kind}`, { hidden: true });
    expect(ownerProp(el, "xml")).toBe(DRAWINGS[`rewards/${kind}-on-navy`]);
    expect(DRAWINGS[`rewards/${kind}-on-navy`]).not.toBe(DRAWINGS[`rewards/${kind}`]);
  });

  test("the six kinds are six different drawings", () => {
    expect(new Set(KINDS.map((k) => DRAWINGS[`rewards/${k}`])).size).toBe(6);
  });
});
