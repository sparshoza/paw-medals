import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import type { Division } from "../domain/dogs";
import { colour } from "../ui/tokens";

/** Body width, body height, leg length, head radius per division. Flat placeholder art. */
const SHAPE: Record<Division, { bw: number; bh: number; leg: number; head: number }> = {
  toy: { bw: 34, bh: 22, leg: 10, head: 13 },
  small: { bw: 42, bh: 26, leg: 14, head: 15 },
  medium: { bw: 52, bh: 30, leg: 20, head: 17 },
  large: { bw: 60, bh: 34, leg: 26, head: 19 },
  giant: { bw: 68, bh: 38, leg: 32, head: 21 },
};

/** One flat dog silhouette per size division on a square of the card colour. Decorative. */
export function DogIllustration({
  division,
  size,
  ground,
}: {
  division: Division;
  size: number;
  ground: "marigold" | "cobalt";
}) {
  const s = SHAPE[division];
  const ink = ground === "marigold" ? colour.navy : colour.white;
  const bg = colour[ground];
  const floor = 92;
  const bodyY = floor - s.leg - s.bh;
  const bx = 50 - s.bw / 2 - 4;
  const hx = bx + s.bw - 2;
  const hy = bodyY - s.head * 0.5;
  return (
    <Svg
      testID={`dog-${division}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Rect width={100} height={100} fill={bg} />
      <G fill={ink}>
        <Ellipse cx={bx + s.bw / 2} cy={bodyY + s.bh / 2} rx={s.bw / 2} ry={s.bh / 2} />
        <Rect x={bx + 4} y={bodyY + s.bh - 4} width={7} height={s.leg + 4} rx={3} />
        <Rect x={bx + s.bw - 12} y={bodyY + s.bh - 4} width={7} height={s.leg + 4} rx={3} />
        <Circle cx={hx} cy={hy} r={s.head} />
        <Path d={`M${hx - s.head * 0.6} ${hy - s.head * 0.5} l-${s.head * 0.5} ${s.head * 1.2} l${s.head * 0.9} -${s.head * 0.3} z`} />
        <Path d={`M${bx + 2} ${bodyY + 6} q-${s.bw * 0.3} -${s.bh * 0.9} -${s.bw * 0.18} -${s.bh * 1.1} q${s.bw * 0.28} ${s.bh * 0.3} ${s.bw * 0.3} ${s.bh * 0.7} z`} />
      </G>
      <Circle cx={hx + s.head * 0.3} cy={hy - 2} r={2.2} fill={bg} />
      <Circle cx={hx + s.head * 0.95} cy={hy + s.head * 0.15} r={2.8} fill={bg} />
    </Svg>
  );
}
