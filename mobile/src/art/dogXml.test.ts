import { DRAWINGS } from "./drawings";
import { dogXml } from "./dogXml";
import { DIVISIONS } from "../domain/dogs";

describe("dogXml", () => {
  test("a small dog on marigold is a 200 square with the tile and ground patch", () => {
    const xml = dogXml("small", false, "marigold");
    expect(xml.startsWith("<svg")).toBe(true);
    expect(xml).toContain('viewBox="0 0 200 200"');
    expect(xml).toContain('fill="#FFA63D"');
    expect(xml).toContain('fill="#FFC27A"');
    expect(xml).not.toContain("<title");
  });

  test("a senior giant on cobalt carries the senior body and the cobalt colours", () => {
    const xml = dogXml("giant", true, "cobalt");
    const body = DRAWINGS["dogs/giant-senior"].replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
    expect(xml).toContain(body.replace(/<title>.*?<\/title>/, ""));
    expect(xml).toContain("#2C48C9");
    expect(xml).toContain("#3657E8");
  });

  test("every division has an adult and a senior drawing", () => {
    expect(DIVISIONS).toHaveLength(5);
    for (const d of DIVISIONS) {
      expect(dogXml(d, false, "cobalt")).toContain("<path");
      expect(dogXml(d, true, "marigold")).toContain("<path");
    }
    expect(Object.keys(DRAWINGS).filter((k) => k.startsWith("dogs/"))).toHaveLength(10);
  });
});
