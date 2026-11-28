import { DIVISIONS, type Division } from "../domain/dogs";

/**
 * The invented selfie the demo attaches for a dog of each size division (seniors use their size
 * division). Mirrors DEMO_SELFIE_BY_DIVISION in src/paw_medals/routes/selfies.py; a Python test
 * reads this file and checks the two agree, so keep one `division: require(...)` per line.
 */
export const DEMO_SELFIE_BY_DIVISION: Record<Division, number> = {
  toy: require("../../assets/demo-selfies/walk-3.png"),
  small: require("../../assets/demo-selfies/walk-5.png"),
  medium: require("../../assets/demo-selfies/walk-1.png"),
  large: require("../../assets/demo-selfies/walk-2.png"),
  giant: require("../../assets/demo-selfies/walk-4.png"),
};

/** Three photos for the demo fan: two others behind in a fixed order, the dog's own last, on top. */
export function fanSelfies(division: Division): number[] {
  const behind = DIVISIONS.filter((d) => d !== division).slice(0, 2);
  return [...behind, division].map((d) => DEMO_SELFIE_BY_DIVISION[d]);
}
