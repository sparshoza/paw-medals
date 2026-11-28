import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import good5k from "../data/tracks/good_5k.json";
import { trackDistanceM, type GeoPoint } from "../domain/geo";
import { DogIllustration } from "./DogIllustration";
import { KilometreStrip } from "./KilometreStrip";
import { MedalStamp } from "./MedalStamp";
import { PawPrints } from "./PawPrints";
import { RouteTrace } from "./RouteTrace";
import { StampRoute } from "./StampRoute";
import { SvgArt } from "./SvgArt";
import { TapedPhoto } from "./TapedPhoto";
import { colour } from "../ui/tokens";
import { ownerProp } from "../../test/webProps";

const points = good5k.points as GeoPoint[];

describe("StampRoute", () => {
  test("draws earned stamps, empty rings and one image label", async () => {
    await render(<StampRoute earned={6} total={10} finished={false} size="card" />);
    expect(screen.getAllByTestId("stamp-earned")).toHaveLength(6);
    expect(screen.getAllByTestId("stamp-empty")).toHaveLength(4);
    expect(
      screen.getByLabelText("Route with paw stamps every 10 miles: 6 stamped, 4 to go, medal at the end"),
    ).toBeTruthy();
  });

  test("on a cobalt card the route is drawn straight on the card in yellow and white", async () => {
    await render(<StampRoute earned={0} total={5} finished={false} size="card" ground="cobalt" />);
    const empty = screen.getAllByTestId("stamp-empty", { includeHiddenElements: true });
    expect(empty).toHaveLength(5);
    for (const e of empty) {
      expect(ownerProp(e, "fill")).toBe(colour.cobaltDeep);
      expect(ownerProp(e, "stroke")).toBe(colour.white);
    }
  });

  test("a finished route fills the medal", async () => {
    await render(<StampRoute earned={10} total={10} finished size="large" />);
    expect(screen.getByTestId("medal-finished")).toBeTruthy();
    expect(screen.queryAllByTestId("stamp-empty")).toHaveLength(0);
  });
});

describe("KilometreStrip", () => {
  test("3.2 km shows the text and three filled markers", async () => {
    await render(<KilometreStrip metres={3200} ground="light" />);
    expect(screen.getByText("3.2 of 5 km")).toBeTruthy();
    expect(screen.getAllByTestId("km-filled", { hidden: true })).toHaveLength(3);
    expect(screen.getAllByTestId("km-empty", { hidden: true })).toHaveLength(1);
    for (const k of ["1 km", "2 km", "3 km", "4 km"]) expect(screen.getByText(k)).toBeTruthy();
  });
});

describe("RouteTrace", () => {
  const distanceM = trackDistanceM(points);

  test("one dotted path of at most 240 vertices, labelled", async () => {
    expect(points.length).toBeGreaterThan(240);
    await render(<RouteTrace points={points} ground="navy" view="live" distanceM={distanceM} />);
    const paths = screen.getAllByTestId("route-path");
    expect(paths).toHaveLength(1);
    const d = paths[0]?.props.d as string;
    expect(d.match(/[ML]/g)?.length).toBeLessThanOrEqual(240);
    // react-native-svg splits the "2 10" string into its numbers.
    expect(paths[0]?.props.strokeDasharray).toEqual(["2", "10"]);
    expect(paths[0]?.props).not.toHaveProperty("strokeDashoffset");
    expect(
      screen.getByLabelText(`Route so far, ${(distanceM / 1000).toFixed(1)} of 5 kilometres`),
    ).toBeTruthy();
    expect(screen.queryByTestId("medal")).toBeNull();
  });

  test("the label reads 5.1 of 5 kilometres at 5100 m", async () => {
    await render(<RouteTrace points={points} ground="light" view="card" distanceM={5100} finished />);
    expect(screen.getByLabelText("Route so far, 5.1 of 5 kilometres")).toBeTruthy();
    expect(screen.getByTestId("medal")).toBeTruthy();
  });

  test("does not mutate the points", async () => {
    const copy = JSON.stringify(points);
    await render(<RouteTrace points={points} ground="navy" view="live" distanceM={distanceM} />);
    expect(JSON.stringify(points)).toBe(copy);
  });
});

describe("decorative art", () => {
  test("PawPrints is hidden from assistive tech", async () => {
    await render(<PawPrints ground="navy" />);
    const el = screen.getByTestId("paw-prints", { hidden: true });
    expect(el.props.accessibilityElementsHidden).toBe(true);
  });

  test("TapedPhoto tape strips are hidden and children stay readable", async () => {
    await render(
      <TapedPhoto caption="Biscuit" tapes={2}>
        <Text>photo</Text>
      </TapedPhoto>,
    );
    const tapes = screen.getAllByTestId("tape", { hidden: true });
    expect(tapes).toHaveLength(2);
    for (const t of tapes) expect(t.props.accessibilityElementsHidden).toBe(true);
    expect(screen.getByText("photo")).toBeTruthy();
    expect(screen.getByText("Biscuit")).toBeTruthy();
  });

  test("a TapedPhoto caption is never cut short: it wraps instead", async () => {
    await render(
      <TapedPhoto caption="Biscuit, 100 miles!">
        <Text>photo</Text>
      </TapedPhoto>,
    );
    expect(screen.getByText("Biscuit, 100 miles!").props.numberOfLines).toBeUndefined();
  });

  test("DogIllustration and MedalStamp render", async () => {
    await render(
      <>
        <DogIllustration division="small" size={96} ground="marigold" />
        <MedalStamp size={48} label="November 5K Medal" finished />
      </>,
    );
    expect(screen.getByTestId("dog-small", { hidden: true })).toBeTruthy();
    expect(screen.getByLabelText("November 5K Medal")).toBeTruthy();
  });

  test("a senior dog gets the senior test id", async () => {
    await render(<DogIllustration division="small" senior size={48} ground="cobalt" />);
    expect(screen.getByTestId("dog-small-senior", { hidden: true })).toBeTruthy();
  });
});

describe("SvgArt", () => {
  test("a drawing without a label is hidden from assistive tech", async () => {
    await render(<SvgArt name="dogs/medium" size={120} />);
    expect(screen.queryByRole("image")).toBeNull();
    const root = screen.root;
    expect(root?.props.accessibilityElementsHidden).toBe(true);
    expect(root?.props.importantForAccessibility).toBe("no-hide-descendants");
  });

  test("a labelled drawing is one image with that label", async () => {
    await render(<SvgArt name="dogs/medium" size={120} label="Biscuit, a medium dog" />);
    expect(screen.getByRole("image", { name: "Biscuit, a medium dog" })).toBeTruthy();
  });
});
