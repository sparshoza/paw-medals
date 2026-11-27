import Svg, { G, Path, Circle } from "react-native-svg";
import { colour } from "../ui/tokens";
import { PawGlyph } from "./PawPrints";
import { MedalGlyph } from "./MedalStamp";

type Props = { earned: number; total: number; finished: boolean; size: "card" | "large" };

const VIEW = { card: { w: 314, h: 96 }, large: { w: 342, h: 130 } } as const;

/** A fixed dotted wave with one stamp per 10 miles and the medal at the end. */
export function StampRoute({ earned, total, finished, size }: Props) {
  const { w, h } = VIEW[size];
  const left = 20;
  const right = w - 36;
  const amp = h * 0.24;
  const at = (f: number) => ({
    x: left + (right - left) * f,
    y: h / 2 + amp * Math.sin(f * Math.PI * 2.5 + 0.4) * (f === 1 ? 0.6 : 1),
  });
  const samples = Array.from({ length: 61 }, (_, i) => at(i / 60));
  const d = samples.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const stamps = Array.from({ length: total }, (_, i) => ({ i, ...at((i + 1) / (total + 1) * 0.94) }));
  const end = at(1);
  const label = `Route with paw stamps every 10 miles: ${earned} stamped, ${Math.max(0, total - earned)} to go, medal at the end`;

  return (
    <Svg
      width="100%"
      viewBox={`0 0 ${w} ${h}`}
      style={{ aspectRatio: w / h }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      <Path d={d} fill="none" stroke={colour.navy} strokeWidth={3} strokeDasharray="2 8" strokeLinecap="round" />
      {stamps.map((s) =>
        s.i < earned ? (
          <G key={s.i} testID="stamp-earned" transform={`translate(${s.x} ${s.y})`}>
            <Circle r={9} fill={colour.navy} />
            <G transform="translate(-6 -6) scale(0.5)">
              <PawGlyph fill={colour.marigold} />
            </G>
          </G>
        ) : (
          <Circle key={s.i} testID="stamp-empty" cx={s.x} cy={s.y} r={8} fill={colour.stampEmpty} stroke={colour.navy} strokeWidth={2} />
        ),
      )}
      <G transform={`translate(${end.x} ${end.y})`}>
        <MedalGlyph finished={finished} />
      </G>
    </Svg>
  );
}
