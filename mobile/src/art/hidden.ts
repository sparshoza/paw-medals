import { isWeb } from "../platform";

type Hidden =
  | { "aria-hidden": true }
  | { accessible: false; accessibilityElementsHidden: true; importantForAccessibility: "no-hide-descendants" };

/**
 * Props that hide a decorative drawing from assistive tech. react-native-svg hands every prop to
 * the DOM on web, so the native-only props there would be invalid attributes (and console errors)
 * while aria-hidden was the one that mattered.
 */
export function decorativeSvg(): Hidden {
  return isWeb()
    ? { "aria-hidden": true }
    : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" };
}
