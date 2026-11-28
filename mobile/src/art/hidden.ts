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

type Labelled =
  | { role: "img"; "aria-label": string }
  | { accessible: true; accessibilityLabel: string; accessibilityRole: "image" };

/**
 * Props that make a drawing one labelled image. On web react-native-svg would hand the native
 * props to the DOM (a bare `accessible` is an invalid attribute), so web gets role and aria-label.
 */
export function labelledSvg(label: string): Labelled {
  return isWeb()
    ? { role: "img", "aria-label": label }
    : { accessible: true, accessibilityLabel: label, accessibilityRole: "image" };
}
