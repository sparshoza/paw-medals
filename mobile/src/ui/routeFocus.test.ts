import { focusHeading } from "./routeFocus";
import { routeTitle } from "./routeTitles";

describe("focusHeading", () => {
  test("gives the h1 a tabindex and focuses it", () => {
    const h1 = { setAttribute: jest.fn(), focus: jest.fn() };
    const doc = { querySelector: jest.fn(() => h1) };
    expect(focusHeading(doc)).toBe(true);
    expect(doc.querySelector).toHaveBeenCalledWith("h1");
    expect(h1.setAttribute).toHaveBeenCalledWith("tabindex", "-1");
    expect(h1.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  test("is a no-op without a heading or a document", () => {
    expect(focusHeading({ querySelector: () => null })).toBe(false);
    expect(focusHeading(undefined)).toBe(false);
  });
});

describe("routeTitle", () => {
  test("matches static and dynamic routes", () => {
    expect(routeTitle("/home")).toBe("Home");
    expect(routeTitle("/race/")).toBe("Race");
    expect(routeTitle("/dogs/new")).toBe("Add a dog");
    expect(routeTitle("/dogs/abc/edit")).toBe("Edit a dog");
    expect(routeTitle("/runs/42/live")).toBe("Live run");
    expect(routeTitle("/races/dog-5k-2026-11-27")).toBe("Race details");
  });

  test("an unknown path has no title", () => {
    expect(routeTitle("/nowhere")).toBeNull();
  });
});
