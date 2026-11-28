import type { Division } from "../domain/dogs";
import { colour } from "../ui/tokens";
import { DOG_PATCH, DRAWINGS, type DrawingName } from "./drawings";

/** The stored drawing without its outer svg tags or its title (the art is decorative). */
function innerBody(svg: string): string {
  return svg
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>\s*$/, "")
    .replace(/<title>[\s\S]*?<\/title>/, "");
}

/** A full 200 by 200 dog illustration: ground tile, ground patch, then the drawn dog. */
export function dogXml(division: Division, senior: boolean, ground: "marigold" | "cobalt"): string {
  const name = `dogs/${division}${senior ? "-senior" : ""}` as DrawingName;
  const [cx, cy, rx, ry] = DOG_PATCH[name] ?? [100, 170, 74, 9];
  const patch = ground === "marigold" ? colour.stampEmpty : colour.cobaltDeep;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' +
    `<rect width="200" height="200" fill="${colour[ground]}"/>` +
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${patch}"/>` +
    innerBody(DRAWINGS[name]) +
    "</svg>"
  );
}
