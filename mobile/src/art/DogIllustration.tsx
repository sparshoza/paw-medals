import { SvgXml } from "react-native-svg";
import type { Division } from "../domain/dogs";
import { decorativeSvg } from "./hidden";
import { dogXml } from "./dogXml";

/** The drawn dog for a size division on a square of the card colour. Decorative. */
export function DogIllustration({
  division,
  senior = false,
  size,
  ground,
}: {
  division: Division;
  senior?: boolean;
  size: number;
  ground: "marigold" | "cobalt";
}) {
  return (
    <SvgXml
      testID={`dog-${division}${senior ? "-senior" : ""}`}
      xml={dogXml(division, senior, ground)}
      width={size}
      height={size}
      {...decorativeSvg()}
    />
  );
}
