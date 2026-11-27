import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, G, Path } from "react-native-svg";
import { fitToView, haversineM, simplify, type GeoPoint } from "../domain/geo";
import { colour } from "../ui/tokens";
import { MedalGlyph } from "./MedalStamp";
import { PawGlyph } from "./PawPrints";

type Props = {
  points: GeoPoint[];
  ground: "navy" | "cobalt" | "marigold" | "light";
  view: "live" | "card";
  finished?: boolean;
  distanceM: number;
  /** Race distance in kilometres, for the label. Races here are 5K. */
  targetKm?: number;
};

const VIEWS = {
  live: { w: 342, h: 400, stroke: 4 },
  card: { w: 314, h: 180, stroke: 3 },
} as const;
const MARKER = 24;
/** Update cadence of live points, so the marker glides rather than jumps. */
const GLIDE_MS = 1000;

/** The GPS drawing: no tiles, a dotted trace fitted to the view. Never mutates `points`. */
export function RouteTrace({ points, ground, view, finished, distanceM, targetKm = 5 }: Props) {
  const { w, h, stroke: width } = VIEWS[view];
  const ink = ground === "navy" || ground === "cobalt" ? colour.yellow : colour.navy;

  const { d, start, end, ticks } = useMemo(() => {
    const fitted = fitToView(points, { w, h, pad: 24, minSpanM: 300 });
    let cum = 0;
    const tickPts: { x: number; y: number }[] = [];
    let next = 1000;
    for (let i = 1; i < points.length; i++) {
      cum += haversineM(points[i - 1] as GeoPoint, points[i] as GeoPoint);
      while (cum >= next) {
        tickPts.push(fitted[i] as { x: number; y: number });
        next += 1000;
      }
    }
    const drawn = simplify(fitted, 240);
    return {
      d: drawn.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" "),
      start: fitted[0],
      end: fitted[fitted.length - 1],
      ticks: tickPts,
    };
  }, [points, w, h]);

  const label = `Route so far, ${(distanceM / 1000).toFixed(1)} of ${targetKm} kilometres`;
  const [layoutW, setLayoutW] = useState(0);
  const scale = layoutW / w;

  return (
    <View testID="route-trace" style={styles.wrap} onLayout={(e: LayoutChangeEvent) => setLayoutW(e.nativeEvent.layout.width)}>
      <Svg
        width="100%"
        viewBox={`0 0 ${w} ${h}`}
        style={{ aspectRatio: w / h }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
      >
        {points.length > 1 ? (
          <Path
            testID="route-path"
            d={d}
            fill="none"
            stroke={ink}
            strokeWidth={width}
            strokeDasharray="2 10"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {ticks.map((t, i) => (
          <Circle key={i} testID="km-tick" cx={t.x} cy={t.y} r={5} fill={ink} />
        ))}
        {start ? <Circle testID="route-start" cx={start.x} cy={start.y} r={8} fill={ink} /> : null}
        {finished && end ? (
          <G transform={`translate(${end.x} ${end.y})`}>
            <MedalGlyph testID="medal" finished />
          </G>
        ) : null}
      </Svg>
      {!finished && end && layoutW > 0 ? <CurrentMarker x={end.x * scale} y={end.y * scale} /> : null}
    </View>
  );
}

/**
 * White paw marker, mounted only once the width is known so its first position is exact.
 * Moves by transform only; later moves glide, reduced motion always jumps.
 */
function CurrentMarker({ x, y }: { x: number; y: number }) {
  const reduced = useReducedMotion();
  const tx = useSharedValue(x - MARKER / 2);
  const ty = useSharedValue(y - MARKER / 2);
  const first = useRef(true);

  useEffect(() => {
    const nx = x - MARKER / 2;
    const ny = y - MARKER / 2;
    if (first.current || reduced) {
      first.current = false;
      tx.set(nx);
      ty.set(ny);
      return;
    }
    const cfg = { duration: GLIDE_MS, easing: Easing.linear };
    tx.set(withTiming(nx, cfg));
    ty.set(withTiming(ny, cfg));
  }, [x, y, reduced, tx, ty]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }],
  }));

  return (
    <Animated.View
      testID="current-marker"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[styles.marker, style]}
    >
      <Svg width={MARKER} height={MARKER} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={10} fill={colour.white} stroke={colour.navy} strokeWidth={2.5} />
        <G transform="translate(6 6) scale(0.5)">
          <PawGlyph fill={colour.navy} />
        </G>
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%" },
  marker: { position: "absolute", left: 0, top: 0, width: MARKER, height: MARKER },
});
