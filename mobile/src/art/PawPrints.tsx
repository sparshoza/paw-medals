import { decorativeSvg } from "./hidden";
import Svg, { Ellipse, G } from "react-native-svg";
import { StyleSheet, View } from "react-native";
import { colour } from "../ui/tokens";

/** One flat paw: a pad and four toes, drawn in a 24 by 24 box. */
export function PawGlyph({ fill }: { fill: string }) {
  return (
    <G fill={fill}>
      <Ellipse cx={12} cy={16} rx={6} ry={4.8} />
      <Ellipse cx={4.6} cy={10.4} rx={2.2} ry={2.9} />
      <Ellipse cx={9.2} cy={5.8} rx={2.2} ry={3} />
      <Ellipse cx={14.8} cy={5.8} rx={2.2} ry={3} />
      <Ellipse cx={19.4} cy={10.4} rx={2.2} ry={2.9} />
    </G>
  );
}

const PRINTS = [
  { x: 24, y: 40, r: -18, s: 1.6 },
  { x: 250, y: 24, r: 14, s: 1.2 },
  { x: 300, y: 170, r: 24, s: 1.8 },
  { x: 40, y: 250, r: -8, s: 1.3 },
  { x: 180, y: 320, r: 20, s: 1.5 },
];

/** Decorative paw prints behind a screen. Hidden from assistive tech. */
export function PawPrints({ ground }: { ground: "navy" | "cobalt" }) {
  const fill = ground === "navy" ? colour.navyRaised : colour.cobaltDeep;
  return (
    <View
      testID="paw-prints"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Svg width="100%" height="100%" viewBox="0 0 342 400" preserveAspectRatio="xMidYMid slice" {...decorativeSvg()}>
        {PRINTS.map((p) => (
          <G key={`${p.x}-${p.y}`} transform={`translate(${p.x} ${p.y}) rotate(${p.r}) scale(${p.s * 2})`}>
            <PawGlyph fill={fill} />
          </G>
        ))}
      </Svg>
    </View>
  );
}
