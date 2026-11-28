import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { isWeb } from "../platform";
import { decorativeSvg, labelledSvg } from "./hidden";

jest.mock("../platform", () => ({ isWeb: jest.fn() }));

describe("labelledSvg", () => {
  test("web: an img role and aria-label, nothing react-native-svg would pass to the DOM as is", () => {
    jest.mocked(isWeb).mockReturnValue(true);
    expect(labelledSvg("Route so far")).toEqual({ role: "img", "aria-label": "Route so far" });
  });

  test("native: an accessible image with the label", () => {
    jest.mocked(isWeb).mockReturnValue(false);
    expect(labelledSvg("Route so far")).toEqual({
      accessible: true,
      accessibilityLabel: "Route so far",
      accessibilityRole: "image",
    });
  });
});

describe("decorativeSvg", () => {
  test("web: only aria-hidden, since react-native-svg passes every prop to the DOM", () => {
    jest.mocked(isWeb).mockReturnValue(true);
    expect(decorativeSvg()).toEqual({ "aria-hidden": true });
  });

  test("native: hidden from VoiceOver and TalkBack", () => {
    jest.mocked(isWeb).mockReturnValue(false);
    expect(decorativeSvg()).toEqual({
      accessible: false,
      accessibilityElementsHidden: true,
      importantForAccessibility: "no-hide-descendants",
    });
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [p] : [];
  });
}

test("no Svg element takes native-only hide props, which reach the DOM on web", () => {
  const root = join(__dirname, "..", "..");
  const offenders: string[] = [];
  for (const file of [...sources(join(root, "app")), ...sources(join(root, "src"))]) {
    const text = readFileSync(file, "utf8");
    const hidden = /const (\w+) = \{[^}]*(accessibilityElementsHidden|importantForAccessibility)/.exec(text)?.[1];
    for (const m of text.matchAll(/<Svg\b[^>]*>/gs)) {
      const tag = m[0];
      // Any accessible prop on an Svg reaches the DOM as an invalid attribute on web.
      if (/accessibilityElementsHidden|importantForAccessibility|\baccessible\b|accessibilityLabel|accessibilityRole/.test(tag)) {
        offenders.push(file);
      }
      if (hidden && tag.includes(`{...${hidden}}`)) offenders.push(file);
    }
  }
  expect(offenders).toEqual([]);
});
