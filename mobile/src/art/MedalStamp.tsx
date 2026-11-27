import Svg, { Circle, G, Path } from "react-native-svg";
import { colour } from "../ui/tokens";

/** The medal in a 28 by 28 box centred on 0,0 (disc radius 12). Used inside other drawings. */
export function MedalGlyph({ finished, testID }: { finished?: boolean; testID?: string }) {
  return (
    <G testID={testID}>
      <Path d="M-8 -2 L-11 13 L-5 10 L-2 14 L1 3 Z" fill={colour.coral} stroke={colour.navy} strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M8 -2 L11 13 L5 10 L2 14 L-1 3 Z" fill={colour.cobalt} stroke={colour.navy} strokeWidth={1.5} strokeLinejoin="round" />
      <Circle r={12} fill={finished ? colour.yellow : colour.white} stroke={colour.navy} strokeWidth={2.5} />
      {finished ? (
        <Path
          testID="medal-finished"
          d="M-5 0 L-1.5 3.6 L5.5 -3.8"
          fill="none"
          stroke={colour.navy}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <Circle r={5} fill="none" stroke={colour.navy} strokeWidth={2} />
      )}
    </G>
  );
}

/** Race and challenge medal: a disc with a ribbon. Labelled when `label` is given, else decorative. */
export function MedalStamp({ label, finished, size }: { label?: string; finished?: boolean; size: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="-16 -16 32 32"
      accessible={label !== undefined}
      accessibilityLabel={label}
      accessibilityRole={label ? "image" : undefined}
      accessibilityElementsHidden={label === undefined}
      importantForAccessibility={label === undefined ? "no-hide-descendants" : "auto"}
      aria-hidden={label === undefined ? true : undefined}
    >
      <MedalGlyph finished={finished} />
    </Svg>
  );
}
