import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet, Text, View } from "react-native";
import { trapTarget } from "./focusTrap";
import { canPin, Screen } from "./Screen";
import { Button } from "./Button";
import { ColourCard, useCardText } from "./ColourCard";
import { RadioList } from "./RadioList";
import { ownerProp } from "../../test/webProps";
import { Sheet } from "./Sheet";
import { StatusChip } from "./StatusChip";
import { colour } from "./tokens";

let mockWeb = false;
jest.mock("../platform", () => ({ isWeb: () => mockWeb }));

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

  test("a reason below the button keeps a 20 px slot, empty while the button works", async () => {
    await render(<Button kind="text" label="Save" reasonBelow disabledReason="Saving waits." onPress={jest.fn()} />);
    const slot = screen.getByTestId("button-reason-slot");
    expect(StyleSheet.flatten(slot.props.style).height).toBe(20);
    expect(screen.queryByText("Saving waits.")).toBeNull();
  });

  test("a reason below sits after the button, in the same slot, and describes the button", async () => {
    mockWeb = true;
    await render(<Button kind="text" label="Save" reasonBelow disabled disabledReason="Saving waits." onPress={jest.fn()} />);
    mockWeb = false;
    const slot = screen.getByTestId("button-reason-slot");
    const reason = screen.getByText("Saving waits.");
    expect(slot).toContainElement(reason);
    const button = screen.getByRole("button", { name: "Save" });
    const host = button.parent?.parent;
    const kids = host?.children ?? [];
    expect(kids.indexOf(slot as never)).toBeGreaterThan(0);
    const id = ownerProp(button, "aria-describedby");
    expect(typeof id).toBe("string");
    expect(ownerProp(reason, "nativeID") ?? reason.props.nativeID).toBe(id);
  });

  test("every label is centred, so a label that wraps stays centred", async () => {
    await render(<Button kind="primary" label="Go" onPress={jest.fn()} />);
    expect(StyleSheet.flatten(screen.getByText("Go").props.style).textAlign).toBe("center");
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
    expect(screen.getByTestId("icon-pause", { includeHiddenElements: true })).toBeTruthy();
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
    // react-native-web 0.21 ignores accessibilityState: the web state needs the aria prop.
    expect(radios.map((r) => ownerProp(r, "aria-checked"))).toEqual([true, false]);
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

describe("RadioList accessibility", () => {
  const options = [
    { value: "a", title: "Alpha", note: "first" },
    { value: "b", title: "Beta", note: "second", disabled: true, disabledNote: "Not yet" },
  ];

  test("row labels carry the note and the disabled reason", async () => {
    await render(<RadioList label="Pick" options={options} value="a" onChange={jest.fn()} />);
    const radios = screen.getAllByRole("radio");
    expect(radios[0]!.props.accessibilityLabel).toBe("Alpha. first");
    expect(radios[1]!.props.accessibilityLabel).toBe("Beta. second. Not yet");
  });

  test("a disabled row dims the title and mark but not the reason", async () => {
    await render(<RadioList label="Pick" options={options} value="a" onChange={jest.fn()} />);
    expect(screen.getByText("Beta").props.style.opacity).toBe(0.5);
    expect(screen.getByText("Not yet").props.style.opacity).toBeUndefined();
    const row = StyleSheet.flatten(screen.getAllByRole("radio")[1]!.props.style);
    expect(row.opacity).toBeUndefined();
  });
});

describe("Screen", () => {
  test("the title is the level 1 heading", async () => {
    await render(
      <Screen ground="light" title="Pick a challenge">
        <Text>body</Text>
      </Screen>,
    );
    const h = screen.getByRole("header");
    expect(h.props["aria-level"]).toBe(1);
  });

  test("the action area pins only on a tall screen at normal text sizes", () => {
    expect(canPin(844, 1)).toBe(true);
    expect(canPin(700, 1.3)).toBe(true);
    expect(canPin(560, 1)).toBe(false);
    expect(canPin(844, 2)).toBe(false);
  });

  test("at a large text scale the action area scrolls with the content, after it", async () => {
    // The jest window reports fontScale 2.
    await render(
      <Screen ground="light" bottom={<Text>action</Text>}>
        <Text>body</Text>
      </Screen>,
    );
    const action = screen.getByText("action");
    type Node = { type?: unknown; parent: Node | null };
    let node: Node | null = action as unknown as Node;
    let insideScroll = false;
    while (node) {
      if (node.type === "RCTScrollView") insideScroll = true;
      node = node.parent;
    }
    expect(insideScroll).toBe(true);
  });
});

describe("trapTarget", () => {
  const mk = (n: number) => {
    const els = Array.from({ length: n }, () => ({ focus: jest.fn() }));
    return { els, root: { querySelectorAll: () => els } };
  };
  test("Tab on the last control wraps to the first", () => {
    const { els, root } = mk(3);
    expect(trapTarget(root, els[2], false)).toBe(els[0]);
    expect(trapTarget(root, els[1], false)).toBeNull();
  });
  test("Shift+Tab on the first control wraps to the last", () => {
    const { els, root } = mk(3);
    expect(trapTarget(root, els[0], true)).toBe(els[2]);
    expect(trapTarget(root, els[1], true)).toBeNull();
  });
  test("an empty dialog traps nothing", () => {
    expect(trapTarget({ querySelectorAll: () => [] }, null, false)).toBeNull();
  });
});

describe("Sheet on web", () => {
  const g = globalThis as unknown as { document?: unknown };
  const original = g.document;
  beforeEach(() => {
    mockWeb = true;
    jest.useFakeTimers();
  });
  afterEach(() => {
    mockWeb = false;
    jest.useRealTimers();
    g.document = original;
  });

  test("is a modal dialog, takes focus on open and gives it back on close", async () => {
    const trigger = { focus: jest.fn() };
    g.document = { activeElement: trigger };
    const focusSpy = jest.spyOn(View.prototype as unknown as { focus: () => void }, "focus");
    const { rerender } = await render(
      <Sheet open={false} onClose={jest.fn()} title="Switch dog">
        <Text>body</Text>
      </Sheet>,
    );
    await rerender(
      <Sheet open onClose={jest.fn()} title="Switch dog">
        <Text>body</Text>
      </Sheet>,
    );
    const dialog = screen.getByLabelText("Switch dog", { exact: true });
    expect(dialog.props["aria-modal"]).toBe(true);
    await jest.runOnlyPendingTimersAsync();
    expect(focusSpy).toHaveBeenCalled();
    await rerender(
      <Sheet open={false} onClose={jest.fn()} title="Switch dog">
        <Text>body</Text>
      </Sheet>,
    );
    expect(trigger.focus).toHaveBeenCalled();
    focusSpy.mockRestore();
  });

  test("Escape closes the dialog and other keys do not", async () => {
    g.document = { activeElement: null };
    const onClose = jest.fn();
    await render(
      <Sheet open onClose={onClose} title="Switch dog">
        <Text>body</Text>
      </Sheet>,
    );
    const dialog = screen.getByLabelText("Switch dog", { exact: true });
    await fireEvent(dialog, "keyDown", { nativeEvent: { key: "a" }, key: "a" });
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent(dialog, "keyDown", {
      nativeEvent: { key: "Escape" },
      key: "Escape",
      preventDefault: jest.fn(),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
