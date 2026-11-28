export type Division = "toy" | "small" | "medium" | "large" | "giant";

export const DIVISIONS: readonly Division[] = ["toy", "small", "medium", "large", "giant"];

const SENIOR_AGE_YEARS = 8;

/** Mirrors size_division in src/paw_medals/domain/divisions.py (lower bound inclusive). */
export function divisionFor(weightLb: number): Division {
  if (weightLb < 10) return "toy";
  if (weightLb < 25) return "small";
  if (weightLb < 50) return "medium";
  if (weightLb <= 90) return "large";
  return "giant";
}

function ymd(iso: string): [number, number, number] {
  return [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
}

/** Whole years on a date, by month-day tuple compare, as the server does. */
export function ageYears(birthdate: string, on: string): number {
  const [by, bm, bd] = ymd(birthdate);
  const [oy, om, od] = ymd(on);
  let years = oy - by;
  if (om < bm || (om === bm && od < bd)) years -= 1;
  return years;
}

/** Mirrors is_senior in src/paw_medals/domain/divisions.py, leap-day birthdays included. */
export function isSenior(birthdate: string, on: string): boolean {
  return ageYears(birthdate, on) >= SENIOR_AGE_YEARS;
}

export type DogPreset = { name: string; breed: string; weight_lb: number; birthdate: string };

export const DEMO_DOGS: readonly DogPreset[] = [
  { name: "Pretzel", breed: "Dachshund", weight_lb: 20, birthdate: "2017-05-02" },
  { name: "Moose", breed: "Great Dane", weight_lb: 130, birthdate: "2021-08-19" },
  { name: "Pip", breed: "Chihuahua", weight_lb: 6, birthdate: "2019-01-10" },
];

export function nextDemoDog(existingNames: string[]): DogPreset | null {
  return DEMO_DOGS.find((d) => !existingNames.includes(d.name)) ?? null;
}
