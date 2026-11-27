import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { Button } from "./Button";
import { ColourCard, useCardText } from "./ColourCard";
import { RadioList } from "./RadioList";
import { Sheet } from "./Sheet";
import { StatusChip } from "./StatusChip";
import { colour } from "./tokens";

describe("Button", () => {
  test("pending shows the pending label and reports disabled", async () => {
    await render(<Button kind="primary" label="Save" pendingLabel="Saving" pending onPress={jest.fn()} />);
    const btn = screen.getByRole("button", { name: "Saving" });
    expect(btn.props.accessibilityState?.disabled ?? btn.props["aria-disabled"]).toBe(true);
    expect(screen.queryByText("Save")).toBeNull();
  });

  test("pending does not fire onPress", async () => {
    const onPress = jest.fn();
    await render(<Button kind="primary" label="Save" pendingLabel="Saving" pending onPress={onPress} />);
    await fireEvent.press(screen.getByText("Saving"));
    expect(onPress).not.toHaveBeenCalled();
  });

  test("a disabled Button renders its reason as text", async () => {
    await render(<Button kind="primary" label="Go" disabled disabledReason="Pick a dog first" onPress={jest.fn()} />);
    expect(screen.getByText("Pick a dog first")).toBeTruthy();
  });

  test("press fires onPress", async () => {
    const onPress = jest.fn();
    await render(<Button kind="secondary" label="Go" onPress={onPress} />);
    await fireEvent.press(screen.getByText("Go"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("no pressable sets android_ripple", async () => {
    await render(<Button kind="primary" label="Go" onPress={jest.fn()} />);
    expect(JSON.stringify(screen.toJSON())).not.toContain("android_ripple");
  });

  test("on a coral card the onCard label is coral on white", async () => {
    await render(
      <ColourCard variant="coral">
        <Button kind="onCard" label="Enter" onPress={jest.fn()} />
      </ColourCard>,
    );
    expect(screen.getByText("Enter").props.style).toEqual(
      expect.objectContaining({ color: colour.coral }),
    );
  });
});

describe("ColourCard", () => {
  function Probe() {
    const t = useCardText();
    return <Text testID="p">{`${t.primary}|${t.muted}`}</Text>;
  }
  test("text colours follow the variant", async () => {
    await render(
      <ColourCard variant="marigold">
        <Probe />
      </ColourCard>,
    );
    expect(screen.getByTestId("p").props.children).toBe(`${colour.navy}|${colour.navy}`);
  });
});

describe("StatusChip", () => {
  test("held renders text and the pause icon", async () => {
    await render(<StatusChip status="held" />);
    expect(screen.getByText("Held")).toBeTruthy();
    expect(screen.getByTestId("icon-pause")).toBeTruthy();
  });
  test("heldForLook text", async () => {
    await render(<StatusChip status="heldForLook" />);
    expect(screen.getByText("Held for a look")).toBeTruthy();
  });
});

describe("RadioList", () => {
  const options = [
    { value: "a", title: "Alpha", note: "first" },
    { value: "b", title: "Beta", disabled: true, disabledNote: "Not yet" },
  ];
  test("rows are radios, the selected is checked, disabled shows its note", async () => {
    const onChange = jest.fn();
    await render(<RadioList label="Pick" options={options} value="a" onChange={onChange} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(2);
    expect(radios[0]!.props.accessibilityState).toEqual(expect.objectContaining({ checked: true }));
    expect(radios[1]!.props.accessibilityState).toEqual(expect.objectContaining({ checked: false }));
    expect(screen.getByText("Not yet")).toBeTruthy();
    await fireEvent.press(radios[1]!);
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(radios[0]!);
    expect(onChange).toHaveBeenCalledWith("a");
  });
});

describe("Sheet", () => {
  test("shows a visible Close button that closes", async () => {
    const onClose = jest.fn();
    await render(
      <Sheet open onClose={onClose} title="Switch dog">
        <Text>body</Text>
      </Sheet>,
    );
    expect(screen.getByText("Switch dog")).toBeTruthy();
    await fireEvent.press(screen.getByText("Close"));
    expect(onClose).toHaveBeenCalled();
  });
});
