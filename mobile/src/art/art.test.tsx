import fs from "fs";
import path from "path";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import good5k from "../data/tracks/good_5k.json";
import { trackDistanceM, type GeoPoint } from "../domain/geo";
import { DogIllustration } from "./DogIllustration";
import { KilometreStrip } from "./KilometreStrip";
import Svg from "react-native-svg";
import { DRAWINGS } from "./drawings";
import { GLYPH, MedalGlyph, MedalStamp } from "./MedalStamp";
import { PawPrints } from "./PawPrints";
import { RouteTrace } from "./RouteTrace";
import { PawStamp, StampRoute } from "./StampRoute";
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
        <MedalStamp size={48} label="November 5K Medal" />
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

type Json = { type: string; props: Record<string, unknown>; children?: Json[] | null };

type Inherited = { stroke: boolean; width: number };

/**
 * Every drawn extent (stroke included) in a rendered tree, from numeric attributes and path data.
 * A <G> passes its stroke and strokeWidth down to children that set neither.
 */
function extents(node: Json | null, out: { x: number[]; y: number[] } = { x: [], y: [] }, inherited: Inherited = { stroke: false, width: 0 }) {
  if (!node) return out;
  const p = node.props;
  const here: Inherited = {
    stroke: p.stroke !== undefined ? p.stroke !== "none" : inherited.stroke,
    width: p.strokeWidth !== undefined ? Number(p.strokeWidth) : inherited.width,
  };
  const half = here.stroke ? here.width / 2 : 0;
  if (p.r !== undefined) {
    const [cx, cy, r] = [Number(p.cx ?? 0), Number(p.cy ?? 0), Number(p.r)];
    out.x.push(cx - r - half, cx + r + half);
    out.y.push(cy - r - half, cy + r + half);
  }
  if (typeof p.d === "string") {
    const n = (p.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    for (let i = 0; i + 1 < n.length; i += 2) {
      out.x.push((n[i] as number) - half, (n[i] as number) + half);
      out.y.push((n[i + 1] as number) - half, (n[i + 1] as number) + half);
    }
  }
  for (const c of node.children ?? []) extents(c, out, here);
  return out;
}

describe("MedalGlyph", () => {
  test.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])("finished=%s onNavy=%s keeps every shape inside -14..14", async (finished, onNavy) => {
    await render(
      <Svg width={28} height={28} viewBox="-14 -14 28 28">
        <MedalGlyph finished={finished} onNavy={onNavy} />
      </Svg>,
    );
    const { x, y } = extents(screen.toJSON() as unknown as Json);
    expect(x.length).toBeGreaterThan(6);
    expect(Math.min(...x)).toBeGreaterThanOrEqual(-14);
    expect(Math.max(...x)).toBeLessThanOrEqual(14);
    expect(Math.min(...y)).toBeGreaterThanOrEqual(-14);
    expect(Math.max(...y)).toBeLessThanOrEqual(14);
    expect(screen.queryAllByTestId("medal-finished")).toHaveLength(finished ? 1 : 0);
  });

  test("on navy adds a white keyline group", async () => {
    const count = async (onNavy: boolean) => {
      await render(
        <Svg>
          <MedalGlyph onNavy={onNavy} />
        </Svg>,
      );
      return (JSON.stringify(screen.toJSON()).match(/"strokeWidth"/g) ?? []).length;
    };
    const plain = await count(false);
    const navy = await count(true);
    expect(navy).toBeGreaterThan(plain);
  });
});

describe("MedalGlyph and art/rewards/medal-glyph*.svg", () => {
  const dir = path.resolve(__dirname, "../../../art/rewards");
  const read = (name: string) => fs.readFileSync(path.join(dir, name), "utf8");
  const attr = (tag: string, name: string) => new RegExp(String.raw`\s${name}="([^"]*)"`).exec(tag)?.[1];
  const tags = (svg: string, el: string) => svg.match(new RegExp(String.raw`<${el}\s[^>]*>`, "g")) ?? [];
  const hex = (c: string) => c.toUpperCase();

  test.each([
    ["medal-glyph.svg", false, false],
    ["medal-glyph-on-navy.svg", false, true],
    ["medal-glyph-finished.svg", true, false],
    ["medal-glyph-finished-on-navy.svg", true, true],
  ])("%s has the JSX's ribbons, discs and colours", (file, finished, onNavy) => {
    const svg = read(file);
    expect(svg).toContain('viewBox="-14 -14 28 28"');
    const paths = tags(svg, "path");
    const circles = tags(svg, "circle");
    const { ribbonLeft, ribbonRight, ribbonStroke, keylineRibbonStroke, disc, ring, check } = GLYPH;

    // Ribbon path data: once drawn, and once more as the white keyline on navy.
    const ribbons = (d: string) => paths.filter((t) => attr(t, "d") === d);
    expect(ribbons(ribbonLeft)).toHaveLength(onNavy ? 2 : 1);
    expect(ribbons(ribbonRight)).toHaveLength(onNavy ? 2 : 1);
    const drawn = (d: string) => ribbons(d).at(-1) as string;
    expect(attr(drawn(ribbonLeft), "fill")).toBe(hex(colour.coral));
    expect(attr(drawn(ribbonRight), "fill")).toBe(hex(colour.cobalt));
    for (const d of [ribbonLeft, ribbonRight]) {
      expect(hex(attr(drawn(d), "stroke") as string)).toBe(hex(colour.navy));
      expect(Number(attr(drawn(d), "stroke-width"))).toBe(ribbonStroke);
      if (onNavy) expect(Number(attr(ribbons(d)[0] as string, "stroke-width"))).toBe(keylineRibbonStroke);
    }

    // Circle attributes: the disc (twice on navy) and, when not finished, the inner ring.
    const discs = circles.filter((t) => attr(t, "r") === String(disc.r));
    expect(discs).toHaveLength(onNavy ? 2 : 1);
    for (const t of discs) {
      expect(Number(attr(t, "cx"))).toBe(disc.cx);
      expect(Number(attr(t, "cy"))).toBe(disc.cy);
    }
    const face = discs.at(-1) as string;
    expect(Number(attr(face, "stroke-width"))).toBe(disc.stroke);
    expect(hex(attr(face, "fill") as string)).toBe(hex(finished ? colour.yellow : colour.white));
    expect(hex(attr(face, "stroke") as string)).toBe(hex(colour.navy));
    if (onNavy) expect(Number(attr(discs[0] as string, "stroke-width"))).toBe(disc.keylineStroke);
    const rings = circles.filter((t) => attr(t, "r") === String(ring.r));
    expect(rings).toHaveLength(finished ? 0 : 1);
    if (!finished) {
      expect(Number(attr(rings[0] as string, "cx"))).toBe(disc.cx);
      expect(Number(attr(rings[0] as string, "cy"))).toBe(disc.cy);
      expect(Number(attr(rings[0] as string, "stroke-width"))).toBe(ring.stroke);
    }

    // The check mark exists only on the finished glyph.
    const checks = paths.filter((t) => attr(t, "d") === check.d);
    expect(checks).toHaveLength(finished ? 1 : 0);
    if (finished) expect(Number(attr(checks[0] as string, "stroke-width"))).toBe(check.stroke);
    // Nothing else is drawn.
    expect(paths).toHaveLength((onNavy ? 4 : 2) + (finished ? 1 : 0));
    expect(circles).toHaveLength((onNavy ? 2 : 1) + (finished ? 0 : 1));
  });
});

describe("PawStamp", () => {
  test("is the earned stamp of the stamp route: a navy disc with a marigold paw", async () => {
    await render(<PawStamp size={32} />);
    const svg = screen.getByTestId("paw-stamp", { includeHiddenElements: true });
    expect(ownerProp(svg, "width")).toBe(32);
    const disc = screen.getByTestId("paw-stamp-disc", { includeHiddenElements: true });
    expect(ownerProp(disc, "fill")).toBe(colour.navy);
  });
});

describe("MedalStamp", () => {
  test("onNavy draws the on-navy medal, otherwise the plain one", async () => {
    await render(<MedalStamp size={44} onNavy />);
    expect(ownerProp(screen.getByTestId("medal-stamp", { hidden: true }), "xml")).toBe(
      DRAWINGS["rewards/medal-on-navy"],
    );
  });

  test("the plain medal is the default", async () => {
    await render(<MedalStamp size={44} />);
    expect(ownerProp(screen.getByTestId("medal-stamp", { hidden: true }), "xml")).toBe(DRAWINGS["rewards/medal"]);
  });
});
