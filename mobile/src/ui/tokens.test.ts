import { colour, type, TEXT_PAIRS } from "./tokens";

describe("tokens", () => {
  test("brand colours", () => {
    expect(colour.navy).toBe("#1C1F3B");
    expect(colour.coral).toBe("#C8402B");
    expect(colour.light).toBe("#F4F6FC");
  });

  test("navy ground never carries coral or cobalt text", () => {
    expect(TEXT_PAIRS.navy).not.toContain(colour.coral);
    expect(TEXT_PAIRS.navy).not.toContain(colour.cobalt);
  });

  test("light ground never carries white, yellow or marigold text", () => {
    for (const c of [colour.white, colour.yellow, colour.marigold]) {
      expect(TEXT_PAIRS.light).not.toContain(c);
    }
  });

  test("marigold carries navy text only", () => {
    expect(TEXT_PAIRS.marigold).toEqual([colour.navy]);
  });

  test("coral never sits on tintLight and inkMuted never on marigold", () => {
    expect(TEXT_PAIRS.tintLight).not.toContain(colour.coral);
    expect(TEXT_PAIRS.marigold).not.toContain(colour.inkMuted);
  });

  test("no type token is under 14 px and small is 14", () => {
    expect(type.small.fontSize).toBe(14);
    for (const t of Object.values(type)) expect(t.fontSize).toBeGreaterThanOrEqual(14);
  });

  test("clock styles use tabular figures", () => {
    expect(type.displayXL.fontVariant).toEqual(["tabular-nums"]);
    expect(type.display.fontVariant).toEqual(["tabular-nums"]);
    expect(type.tabular.fontVariant).toEqual(["tabular-nums"]);
  });
});
