import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import type { Board } from "../domain/race";
import { BoardPicker } from "./BoardPicker";
import { ownerProp } from "../../test/webProps";

const BOARDS: Board[] = ["medium", "overall", "toy", "senior"];

function Harness({ onChange, start = "medium" }: { onChange(b: Board): void; start?: Board }) {
  const [value, setValue] = useState<Board>(start);
  return (
    <BoardPicker
      boards={BOARDS}
      value={value}
      onChange={(b) => {
        onChange(b);
        setValue(b);
      }}
    />
  );
}

const key = (name: string) => ({ nativeEvent: { key: name }, preventDefault: jest.fn() });

describe("BoardPicker keyboard", () => {
  test("only the selected tab is a tab stop", async () => {
    await render(<Harness onChange={jest.fn()} />);
    const stops = screen.getAllByRole("tab").map((t) => t.props.tabIndex);
    expect(stops).toEqual([0, -1, -1, -1]);
    // react-native-web 0.21 ignores accessibilityState: aria-selected is what reaches the DOM.
    expect(screen.getAllByRole("tab").map((t) => ownerProp(t, "aria-selected"))).toEqual([true, false, false, false]);
  });

  test("ArrowRight and ArrowLeft move the selection and the tab stop", async () => {
    const onChange = jest.fn();
    await render(<Harness onChange={onChange} />);
    await fireEvent(screen.getByRole("tab", { name: "Medium" }), "keyDown", key("ArrowRight"));
    expect(onChange).toHaveBeenLastCalledWith("overall");
    expect(screen.getAllByRole("tab").map((t) => t.props.tabIndex)).toEqual([-1, 0, -1, -1]);
    await fireEvent(screen.getByRole("tab", { name: "Overall" }), "keyDown", key("ArrowLeft"));
    expect(onChange).toHaveBeenLastCalledWith("medium");
    expect(screen.getAllByRole("tab").map((t) => t.props.tabIndex)).toEqual([0, -1, -1, -1]);
  });

  test("Home and End jump to the ends and the ends do not wrap", async () => {
    const onChange = jest.fn();
    await render(<Harness onChange={onChange} start="toy" />);
    await fireEvent(screen.getByRole("tab", { name: "Toy" }), "keyDown", key("End"));
    expect(onChange).toHaveBeenLastCalledWith("senior");
    await fireEvent(screen.getByRole("tab", { name: "Senior" }), "keyDown", key("ArrowRight"));
    expect(onChange).toHaveBeenLastCalledWith("senior");
    await fireEvent(screen.getByRole("tab", { name: "Senior" }), "keyDown", key("Home"));
    expect(onChange).toHaveBeenLastCalledWith("medium");
    expect(screen.getByRole("tab", { name: "Medium" }).props.accessibilityState.selected).toBe(true);
  });
});
