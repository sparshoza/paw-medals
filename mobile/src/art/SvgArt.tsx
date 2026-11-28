import { SvgXml } from "react-native-svg";
import { DRAWINGS, type DrawingName } from "./drawings";
import { decorativeSvg, labelledSvg } from "./hidden";

/**
 * A drawing generated from art/ (see scripts/build_art.py). Decorative unless it has a label, in
 * which case it is one labelled image.
 */
export function SvgArt({ name, size, label }: { name: DrawingName; size: number; label?: string }) {
  return (
    <SvgXml
      xml={DRAWINGS[name]}
      width={size}
      height={size}
      {...(label ? labelledSvg(label) : decorativeSvg())}
    />
  );
}
