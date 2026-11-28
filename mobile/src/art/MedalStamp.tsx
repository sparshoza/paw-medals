import { Circle, G, Path, SvgXml } from "react-native-svg";
import { colour } from "../ui/tokens";
import { DRAWINGS } from "./drawings";
import { decorativeSvg, labelledSvg } from "./hidden";

/**
 * The numbers the glyph JSX draws with: a hand copy of art/rewards/medal-glyph*.svg, exported so
 * a test can compare them with those files.
 */
export const GLYPH = {
  ribbonLeft: "M-10.8 -12.2 L-4.6 -12.2 L2.5 -2 L-3.5 1 Z",
  ribbonRight: "M10.8 -12.2 L4.6 -12.2 L-2.5 -2 L3.5 1 Z",
  ribbonStroke: 1.5,
  keylineRibbonStroke: 3.5,
  disc: { cx: 0, cy: 2, r: 9.5, stroke: 2, keylineStroke: 4 },
  ring: { r: 4.3, stroke: 1.8 },
  check: { d: "M-4.3 2.3 L-1.3 5.3 L4.6 -1", stroke: 2.4 },
} as const;

/**
 * The medal drawn from art/rewards/medal-glyph*.svg, in a 28 by 28 box centred on 0,0 (every
 * shape stays inside -14..14): a disc of radius 9.5 centred on (0, 2) with a V ribbon from the top
 * edge. Used inside other drawings, so it is JSX rather than SvgXml. `onNavy` adds the white
 * keyline that keeps the navy outline visible on a navy ground.
 */
export function MedalGlyph({
  finished,
  testID,
  onNavy = false,
}: {
  finished?: boolean;
  testID?: string;
  onNavy?: boolean;
}) {
  return (
    <G testID={testID}>
      {onNavy ? (
        <G fill={colour.white} stroke={colour.white} strokeLinejoin="round">
          <Path d={GLYPH.ribbonLeft} strokeWidth={GLYPH.keylineRibbonStroke} />
          <Path d={GLYPH.ribbonRight} strokeWidth={GLYPH.keylineRibbonStroke} />
          <Circle cx={GLYPH.disc.cx} cy={GLYPH.disc.cy} r={GLYPH.disc.r} strokeWidth={GLYPH.disc.keylineStroke} />
        </G>
      ) : null}
      <Path d={GLYPH.ribbonLeft} fill={colour.coral} stroke={colour.navy} strokeWidth={GLYPH.ribbonStroke} strokeLinejoin="round" />
      <Path d={GLYPH.ribbonRight} fill={colour.cobalt} stroke={colour.navy} strokeWidth={GLYPH.ribbonStroke} strokeLinejoin="round" />
      <Circle
        cx={GLYPH.disc.cx}
        cy={GLYPH.disc.cy}
        r={GLYPH.disc.r}
        fill={finished ? colour.yellow : colour.white}
        stroke={colour.navy}
        strokeWidth={GLYPH.disc.stroke}
      />
      {finished ? (
        <Path
          testID="medal-finished"
          d={GLYPH.check.d}
          fill="none"
          stroke={colour.navy}
          strokeWidth={GLYPH.check.stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <Circle cx={GLYPH.disc.cx} cy={GLYPH.disc.cy} r={GLYPH.ring.r} fill="none" stroke={colour.navy} strokeWidth={GLYPH.ring.stroke} />
      )}
    </G>
  );
}

/**
 * The finisher medal drawing (a disc with a paw and a dotted route rim, on a coral and cobalt
 * ribbon). Labelled when `label` is given, else decorative. `onNavy` picks the twin with a white
 * keyline for navy grounds.
 */
export function MedalStamp({
  label,
  size,
  onNavy = false,
}: {
  label?: string;
  size: number;
  onNavy?: boolean;
}) {
  return (
    <SvgXml
      testID="medal-stamp"
      xml={DRAWINGS[onNavy ? "rewards/medal-on-navy" : "rewards/medal"]}
      width={size}
      height={size}
      {...(label === undefined ? decorativeSvg() : labelledSvg(label))}
    />
  );
}
