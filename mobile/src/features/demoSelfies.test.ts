import { DIVISIONS } from "../domain/dogs";
import { DEMO_SELFIE_BY_DIVISION, fanSelfies } from "./demoSelfies";

/** jest-expo turns a bundled image into { testUri } with its path. */
const file = (source: unknown) => String((source as { testUri: string }).testUri).split("/").pop();

test("every division has its own bundled selfie", () => {
  expect(Object.keys(DEMO_SELFIE_BY_DIVISION).sort()).toEqual([...DIVISIONS].sort());
  expect(file(DEMO_SELFIE_BY_DIVISION.medium)).toBe("walk-1.png");
  expect(file(DEMO_SELFIE_BY_DIVISION.small)).toBe("walk-5.png");
  expect(new Set(DIVISIONS.map((d) => file(DEMO_SELFIE_BY_DIVISION[d]))).size).toBe(DIVISIONS.length);
});

test.each(DIVISIONS)("the %s fan holds three photos, the dog's own last (on top)", (division) => {
  const fan = fanSelfies(division);
  expect(fan).toHaveLength(3);
  expect(fan[2]).toBe(DEMO_SELFIE_BY_DIVISION[division]);
  expect(new Set(fan).size).toBe(3);
});

test("the two photos behind keep a fixed order", () => {
  expect(fanSelfies("medium").map(file)).toEqual(["walk-3.png", "walk-5.png", "walk-1.png"]);
  expect(fanSelfies("small").map(file)).toEqual(["walk-3.png", "walk-1.png", "walk-5.png"]);
  expect(fanSelfies("toy").map(file)).toEqual(["walk-5.png", "walk-1.png", "walk-3.png"]);
});
