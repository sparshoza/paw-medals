import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { withTiming } from "react-native-reanimated";
import good5k from "../data/tracks/good_5k.json";
import type { GeoPoint } from "../domain/geo";
import { RouteTrace } from "./RouteTrace";

let mockReduced = false;
jest.mock("react-native-reanimated", () => {
  const actual = jest.requireActual("react-native-reanimated");
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    withTiming: jest.fn((...a: unknown[]) => actual.withTiming(...a)),
    useReducedMotion: () => mockReduced,
  };
});

const all = good5k.points as GeoPoint[];
const first = all.slice(0, 120);
const more = all.slice(0, 200);
const timing = withTiming as jest.Mock;

async function layout() {
  await fireEvent(screen.getByTestId("route-trace"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 400 } },
  });
}

beforeEach(() => {
  mockReduced = false;
  timing.mockClear();
});

describe("RouteTrace current marker", () => {
  test("is absent before layout, then appears with an instant first position", async () => {
    await render(<RouteTrace points={first} ground="navy" view="live" distanceM={1000} />);
    expect(screen.queryByTestId("current-marker", { hidden: true })).toBeNull();
    await layout();
    expect(screen.getByTestId("current-marker", { hidden: true })).toBeTruthy();
    expect(timing).not.toHaveBeenCalled();
  });

  test("later moves glide", async () => {
    const { rerender } = await render(<RouteTrace points={first} ground="navy" view="live" distanceM={1000} />);
    await layout();
    await act(async () => {
      await rerender(<RouteTrace points={more} ground="navy" view="live" distanceM={1800} />);
    });
    expect(timing).toHaveBeenCalled();
  });

  test("reduced motion always jumps", async () => {
    mockReduced = true;
    const { rerender } = await render(<RouteTrace points={first} ground="navy" view="live" distanceM={1000} />);
    await layout();
    await act(async () => {
      await rerender(<RouteTrace points={more} ground="navy" view="live" distanceM={1800} />);
    });
    expect(timing).not.toHaveBeenCalled();
  });

  test("finished hides the marker", async () => {
    await render(<RouteTrace points={more} ground="navy" view="live" distanceM={5100} finished />);
    await layout();
    expect(screen.queryByTestId("current-marker", { hidden: true })).toBeNull();
  });
});

test("fit mode starts from a zero basis, so the drawing it already holds never stops it shrinking", async () => {
  // A flex basis of 0% resolves to the content height inside a scroll view on the web, so the
  // drawing sized for a taller box kept the screen 8 px too tall when the bottom button grew.
  await render(<RouteTrace points={first} ground="navy" view="live" distanceM={0} fit fitMinHeight={120} />);
  const flat = StyleSheet.flatten(screen.getByTestId("route-trace").props.style);
  expect(flat.flexBasis).toBe(0);
  expect(flat.flexGrow).toBe(1);
  expect(flat.overflow).toBe("hidden");
  expect(flat.minHeight).toBe(120);
});
