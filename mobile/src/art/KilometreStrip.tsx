import Svg, { Circle, G, Line } from "react-native-svg";
import { StyleSheet, View } from "react-native";
import { AppText } from "../ui/AppText";
import { colour } from "../ui/tokens";
import { MedalGlyph } from "./MedalStamp";

const W = 300;
const X0 = 16;
const X1 = W - 28;

/** A straight dotted line with a marker per kilometre and the medal at 5K. */
export function KilometreStrip({ metres, ground }: { metres: number; ground: "navy" | "light" }) {
  const stroke = ground === "navy" ? colour.yellow : colour.navy;
  const text = ground === "navy" ? "white" : "navy";
  const km = Math.max(0, metres) / 1000;
  const shown = Math.min(km, 5);
  const xs = [1, 2, 3, 4].map((k) => X0 + ((X1 - X0) * k) / 5);

  return (
    <View style={styles.wrap}>
      <Svg width="100%" viewBox={`0 0 ${W} 36`} style={styles.svg}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <Line x1={X0} y1={18} x2={X1} y2={18} stroke={stroke} strokeWidth={3} strokeDasharray="2 8" strokeLinecap="round" />
        {xs.map((x, i) =>
          km >= i + 1 ? (
            <Circle key={i} testID="km-filled" cx={x} cy={18} r={7} fill={stroke} />
          ) : (
            <Circle key={i} testID="km-empty" cx={x} cy={18} r={6} fill="none" stroke={stroke} strokeWidth={2} />
          ),
        )}
        <G transform={`translate(${X1 + 4} 18)`}>
          <MedalGlyph finished={km >= 5} />
        </G>
      </Svg>
      <View style={styles.labels}>
        {xs.map((x, i) => (
          <View key={i} style={[styles.label, { left: `${((x - 24) / W) * 100}%` }]}>
            <AppText variant="small" colour={text}>{`${i + 1} km`}</AppText>
          </View>
        ))}
      </View>
      <AppText variant="tabular" colour={text}>{`${shown.toFixed(1)} of 5 km`}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", gap: 4 },
  svg: { aspectRatio: W / 36 },
  labels: { height: 20 },
  label: { position: "absolute", width: 48, alignItems: "center" },
});
