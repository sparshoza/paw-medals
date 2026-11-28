import { SvgXml } from "react-native-svg";
import { DRAWINGS, type DrawingName } from "./drawings";
import { decorativeSvg } from "./hidden";

export type BadgeKind = "medal" | "charm" | "podium-1" | "podium-2" | "podium-3" | "best-in-breed";

/**
 * A reward drawing at a small size. Always decorative: the words sit next to it (never colour or
 * picture alone). `onNavy` picks the twin with a white keyline for navy grounds.
 */
export function Badge({ kind, size, onNavy = false }: { kind: BadgeKind; size: number; onNavy?: boolean }) {
  const name = `rewards/${kind}${onNavy ? "-on-navy" : ""}` as DrawingName;
  return (
    <SvgXml testID={`badge-${kind}`} xml={DRAWINGS[name]} width={size} height={size} {...decorativeSvg()} />
  );
}
