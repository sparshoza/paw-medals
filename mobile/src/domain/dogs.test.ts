import { ageYears, DEMO_DOGS, divisionFor, isSenior, nextDemoDog } from "./dogs";

describe("divisionFor", () => {
  it.each([
    [9.99, "toy"],
    [10, "small"],
    [24.99, "small"],
    [25, "medium"],
    [49.99, "medium"],
    [50, "large"],
    [90, "large"],
    [90.01, "giant"],
  ])("%d lb is %s", (lb, division) => {
    expect(divisionFor(lb)).toBe(division);
  });
});

describe("isSenior", () => {
  it("turns senior on the eighth birthday", () => {
    expect(isSenior("2018-11-21", "2026-11-21")).toBe(true);
    expect(isSenior("2018-11-21", "2026-11-20")).toBe(false);
  });

  it("mirrors the server for a leap-day birthday (month-day tuple compare)", () => {
    expect(isSenior("2016-02-29", "2024-02-28")).toBe(false);
    expect(isSenior("2016-02-29", "2024-02-29")).toBe(true);
    expect(isSenior("2016-02-29", "2025-02-28")).toBe(true);
    expect(isSenior("2016-02-29", "2025-03-01")).toBe(true);
  });
});

describe("ageYears", () => {
  it("counts whole years", () => {
    expect(ageYears("2022-03-14", "2026-11-27")).toBe(4);
    expect(ageYears("2022-03-14", "2027-03-13")).toBe(4);
    expect(ageYears("2022-03-14", "2027-03-14")).toBe(5);
  });
});

describe("demo dogs", () => {
  it("offers the presets in order", () => {
    expect(DEMO_DOGS.map((d) => d.name)).toEqual(["Pretzel", "Moose", "Pip"]);
    expect(nextDemoDog(["Biscuit"])?.name).toBe("Pretzel");
    expect(nextDemoDog(["Biscuit", "Pretzel"])?.name).toBe("Moose");
    expect(nextDemoDog(["Pretzel", "Moose", "Pip"])).toBeNull();
  });

  it("has the brief values", () => {
    expect(DEMO_DOGS[0]).toEqual({
      name: "Pretzel",
      breed: "Dachshund",
      weight_lb: 20,
      birthdate: "2017-05-02",
    });
    expect(DEMO_DOGS[1]).toEqual({
      name: "Moose",
      breed: "Great Dane",
      weight_lb: 130,
      birthdate: "2021-08-19",
    });
    expect(DEMO_DOGS[2]).toEqual({
      name: "Pip",
      breed: "Chihuahua",
      weight_lb: 6,
      birthdate: "2019-01-10",
    });
  });
});
