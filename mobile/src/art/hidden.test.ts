import { isWeb } from "../platform";
import { decorativeSvg } from "./hidden";

jest.mock("../platform", () => ({ isWeb: jest.fn() }));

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
