import { requiresSession } from "./guard";

describe("requiresSession", () => {
  test.each([
    "/home",
    "/race",
    "/dog",
    "/dogs/new",
    "/challenges",
    "/enrollments/1/reward",
    "/walks/track",
    "/races/dog-5k/enter",
    "/runs/1/live",
    "/desk",
  ])("%s needs a session", (path) => {
    expect(requiresSession(path)).toBe(true);
  });

  test.each(["/", "/about", "/nowhere", "/homework"])("%s is open", (path) => {
    expect(requiresSession(path)).toBe(false);
  });

  test("a trailing slash or query does not matter", () => {
    expect(requiresSession("/home/")).toBe(true);
    expect(requiresSession("/desk?x=1")).toBe(true);
  });
});
