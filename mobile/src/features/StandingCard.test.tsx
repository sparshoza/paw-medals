import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { StandingCard } from "./StandingCard";

test("every standing row has a 24 px icon slot, so a row without an icon lines up with the rest", async () => {
  await render(
    <StandingCard
      dogName="Biscuit"
      lines={[
        { text: "2nd of 3 in medium", icon: "medal" },
        { text: "4th of 32 overall", icon: null },
        { text: "Best in breed: Mixed breed", icon: "rosette" },
      ]}
    />,
  );
  const slots = screen.getAllByTestId("standing-icon", { includeHiddenElements: true });
  expect(slots).toHaveLength(3);
  for (const slot of slots) expect(StyleSheet.flatten(slot.props.style).width).toBe(24);
});

test("the held line has the same slot", async () => {
  await render(<StandingCard dogName="Biscuit" lines={[]} held />);
  const slots = screen.getAllByTestId("standing-icon", { includeHiddenElements: true });
  expect(slots).toHaveLength(1);
  expect(StyleSheet.flatten(slots[0]!.props.style).width).toBe(24);
});
