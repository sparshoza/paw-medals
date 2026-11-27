import {
  durationText,
  kmText,
  localToday,
  metresToMilesText,
  milesToMetres,
  ordinal,
  paceText,
  spokenDuration,
} from "./units";

describe("units", () => {
  it("formats metres as miles with one decimal", () => {
    expect(metresToMilesText(100423)).toBe("62.4");
    expect(metresToMilesText(60511)).toBe("37.6");
  });

  it("converts miles to whole metres", () => {
    expect(milesToMetres(3.4)).toBe(5472);
  });

  it("formats kilometres with one decimal", () => {
    expect(kmText(5051)).toBe("5.1");
    expect(kmText(5000)).toBe("5.0");
  });

  it("formats durations", () => {
    expect(durationText(2024)).toBe("33:44");
    expect(durationText(3723)).toBe("1:02:03");
    expect(durationText(59)).toBe("0:59");
  });

  it("speaks durations", () => {
    expect(spokenDuration(2024)).toBe("33 minutes 44 seconds");
    expect(spokenDuration(3723)).toBe("1 hour 2 minutes 3 seconds");
    expect(spokenDuration(60)).toBe("1 minute");
  });

  it("derives per-mile pace from the rounded per-km seconds", () => {
    // 2024 s over 5 km is 404.8 s per km, shown as 405 (6:45); per mile is 405 * 1.609344 = 652 s.
    expect(paceText(2024, 5000)).toEqual({ perKm: "6:45", perMi: "10:52" });
  });

  it("returns empty pace for no distance", () => {
    expect(paceText(100, 0)).toEqual({ perKm: "", perMi: "" });
  });

  it("writes ordinals", () => {
    expect(ordinal(1)).toBe("1st");
    expect(ordinal(2)).toBe("2nd");
    expect(ordinal(3)).toBe("3rd");
    expect(ordinal(4)).toBe("4th");
    expect(ordinal(11)).toBe("11th");
    expect(ordinal(12)).toBe("12th");
    expect(ordinal(13)).toBe("13th");
    expect(ordinal(22)).toBe("22nd");
  });

  it("writes the device local date", () => {
    expect(localToday(new Date(2026, 10, 27, 23, 30))).toBe("2026-11-27");
    expect(localToday(new Date(2026, 10, 27, 0, 30))).toBe("2026-11-27");
    expect(localToday(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
  });
});
