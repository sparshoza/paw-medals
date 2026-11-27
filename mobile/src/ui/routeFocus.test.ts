import { hiddenWhenBlocked } from "./AppShell";
import { focusHeading, focusHeadingSoon } from "./routeFocus";
import { routeTitle } from "./routeTitles";

type FakeHeading = {
  setAttribute: jest.Mock;
  focus: jest.Mock;
  getClientRects(): { length: number };
  closest(selector: string): unknown;
};
const heading = (visible = true, inert = false): FakeHeading => ({
  setAttribute: jest.fn(),
  focus: jest.fn(),
  getClientRects: () => ({ length: visible ? 1 : 0 }),
  closest: (selector: string) => (inert && selector.includes("[inert]") ? {} : null),
});
const docOf = (...h1s: FakeHeading[]) => ({ querySelectorAll: jest.fn(() => h1s) });

describe("focusHeading", () => {
  test("gives the h1 a tabindex and focuses it", () => {
    const h1 = heading();
    const doc = docOf(h1);
    expect(focusHeading(doc)).toBe(true);
    expect(doc.querySelectorAll).toHaveBeenCalledWith("h1");
    expect(h1.setAttribute).toHaveBeenCalledWith("tabindex", "-1");
    expect(h1.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  test("skips the h1 of a screen that is still mounted but hidden", () => {
    const hiddenTab = heading(false);
    const shown = heading(true);
    expect(focusHeading(docOf(hiddenTab, shown))).toBe(true);
    expect(hiddenTab.focus).not.toHaveBeenCalled();
    expect(shown.focus).toHaveBeenCalledTimes(1);
  });

  test("an inactive tab is still rendered but inert: its heading is skipped", () => {
    const race = heading(true);
    const homeTab = heading(true, true);
    focusHeading(docOf(race, homeTab));
    expect(homeTab.focus).not.toHaveBeenCalled();
    expect(race.focus).toHaveBeenCalledTimes(1);
  });

  test("a pushed screen's heading wins over the still-rendered screen under it", () => {
    const under = heading(true);
    const top = heading(true);
    focusHeading(docOf(under, top));
    expect(top.focus).toHaveBeenCalledTimes(1);
    expect(under.focus).not.toHaveBeenCalled();
  });

  test("is a no-op without a visible heading or a document", () => {
    expect(focusHeading(docOf())).toBe(false);
    expect(focusHeading(docOf(heading(false)))).toBe(false);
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

describe("focusHeadingSoon", () => {
  test("focuses at once when the heading is there", () => {
    const h1 = heading();
    const raf = jest.fn();
    focusHeadingSoon(docOf(h1), raf);
    expect(h1.focus).toHaveBeenCalledTimes(1);
    expect(raf).not.toHaveBeenCalled();
  });

  test("keeps retrying for a few frames until the new screen paints its heading", () => {
    const h1 = heading(false);
    let visible = false;
    h1.getClientRects = () => ({ length: visible ? 1 : 0 });
    const frames: (() => void)[] = [];
    focusHeadingSoon(docOf(h1), (cb) => frames.push(cb));
    frames.shift()?.();
    frames.shift()?.();
    expect(h1.focus).not.toHaveBeenCalled();
    visible = true;
    frames.shift()?.();
    expect(h1.focus).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(0);
  });

  test("gives up after the frame budget", () => {
    const frames: (() => void)[] = [];
    focusHeadingSoon(docOf(heading(false)), (cb) => frames.push(cb));
    let n = 0;
    while (frames.length > 0 && n < 100) {
      frames.shift()?.();
      n += 1;
    }
    expect(n).toBeLessThanOrEqual(120);
  });
});

describe("hiddenWhenBlocked", () => {
  test("adds nothing when not blocked", () => {
    expect(hiddenWhenBlocked(false, true)).toEqual({});
  });
  test("web: aria-hidden and inert, which also removes tab stops", () => {
    expect(hiddenWhenBlocked(true, true)).toEqual({ "aria-hidden": true, inert: true });
  });
  test("native: hides descendants from screen readers", () => {
    expect(hiddenWhenBlocked(true, false)).toMatchObject({
      importantForAccessibility: "no-hide-descendants",
      accessibilityElementsHidden: true,
    });
  });
});
