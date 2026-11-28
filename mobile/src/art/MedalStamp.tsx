import { Circle, G, Path, SvgXml } from "react-native-svg";
import { colour } from "../ui/tokens";
import { DRAWINGS } from "./drawings";
import { decorativeSvg, labelledSvg } from "./hidden";

const RIBBON_LEFT = "M-10.8 -12.2 L-4.6 -12.2 L2.5 -2 L-3.5 1 Z";
const RIBBON_RIGHT = "M10.8 -12.2 L4.6 -12.2 L-2.5 -2 L3.5 1 Z";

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
          <Path d={RIBBON_LEFT} strokeWidth={3.5} />
          <Path d={RIBBON_RIGHT} strokeWidth={3.5} />
          <Circle cx={0} cy={2} r={9.5} strokeWidth={4} />
        </G>
      ) : null}
      <Path d={RIBBON_LEFT} fill={colour.coral} stroke={colour.navy} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d={RIBBON_RIGHT} fill={colour.cobalt} stroke={colour.navy} strokeWidth={1.5} strokeLinejoin="round" />
      <Circle cx={0} cy={2} r={9.5} fill={finished ? colour.yellow : colour.white} stroke={colour.navy} strokeWidth={2} />
      {finished ? (
        <Path
          testID="medal-finished"
          d="M-4.3 2.3 L-1.3 5.3 L4.6 -1"
          fill="none"
          stroke={colour.navy}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <Circle cx={0} cy={2} r={4.3} fill="none" stroke={colour.navy} strokeWidth={1.8} />
      )}
    </G>
  );
}

/**
 * The finisher medal drawing (a disc with a paw and a dotted route rim, on a coral and cobalt
 * ribbon). Labelled when `label` is given, else decorative. `onNavy` picks the twin with a white
 * keyline for navy grounds. The drawing is the same finished or not, so `finished` is accepted
 * for existing callers and ignored.
 */
export function MedalStamp({
  label,
  size,
  onNavy = false,
}: {
  label?: string;
  finished?: boolean;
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
