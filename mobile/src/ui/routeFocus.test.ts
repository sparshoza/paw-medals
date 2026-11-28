import { hiddenWhenBlocked } from "./AppShell";
import { FRAME_BUDGET, focusHeading, focusHeadingSoon } from "./routeFocus";
import { routeTitle } from "./routeTitles";

type FakeHeading = {
  setAttribute: jest.Mock;
  focus: jest.Mock;
  getClientRects(): { length: number };
  closest(selector: string): unknown;
  isConnected: boolean;
};
type Listener = () => void;
type FakeDoc = {
  querySelectorAll: jest.Mock;
  activeElement: unknown;
  body: unknown;
  headings: FakeHeading[];
  listeners: Map<string, Listener>;
  addEventListener: jest.Mock;
  removeEventListener: jest.Mock;
};
const BODY = { tag: "body" };
let current: FakeDoc | null = null;
const heading = (visible = true, inert = false): FakeHeading => {
  const h: FakeHeading = {
    setAttribute: jest.fn(),
    focus: jest.fn(() => {
      if (current) current.activeElement = h;
    }),
    getClientRects: () => ({ length: visible ? 1 : 0 }),
    closest: (selector: string) => (inert && selector.includes("[inert]") ? {} : null),
    isConnected: true,
  };
  return h;
};
const docOf = (...h1s: FakeHeading[]): FakeDoc => {
  const doc: FakeDoc = {
    headings: h1s,
    querySelectorAll: jest.fn(() => doc.headings),
    activeElement: BODY,
    body: BODY,
    listeners: new Map(),
    addEventListener: jest.fn((type: string, fn: Listener, capture?: boolean) => {
      if (capture) doc.listeners.set(type, fn);
    }),
    removeEventListener: jest.fn((type: string, fn: Listener) => {
      if (doc.listeners.get(type) === fn) doc.listeners.delete(type);
    }),
  };
  current = doc;
  return doc;
};
/** Runs queued frames one at a time, at most `cap`, and says how many ran. */
function drain(frames: (() => void)[], cap = 1000): number {
  let n = 0;
  while (frames.length > 0 && n < cap) {
    frames.shift()?.();
    n += 1;
  }
  return n;
}

describe("focusHeading", () => {
  test("gives the h1 a tabindex and focuses it", () => {
    const h1 = heading();
    const doc = docOf(h1);
    expect(focusHeading(doc)).toBe(h1);
    expect(doc.querySelectorAll).toHaveBeenCalledWith("h1");
    expect(h1.setAttribute).toHaveBeenCalledWith("tabindex", "-1");
    expect(h1.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  test("skips the h1 of a screen that is still mounted but hidden", () => {
    const hiddenTab = heading(false);
    const shown = heading(true);
    expect(focusHeading(docOf(hiddenTab, shown))).toBe(shown);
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
    expect(focusHeading(docOf())).toBeNull();
    expect(focusHeading(docOf(heading(false)))).toBeNull();
    expect(focusHeading(undefined)).toBeNull();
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
    const frames: (() => void)[] = [];
    focusHeadingSoon(docOf(h1), (cb) => frames.push(cb));
    expect(h1.focus).toHaveBeenCalledTimes(1);
    drain(frames);
    // Still focused, so watching never focuses it again.
    expect(h1.focus).toHaveBeenCalledTimes(1);
  });

  test("keeps retrying until the new screen paints its heading", () => {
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
  });

  test("a loading heading swapped for the loaded one: focus follows to the new h1", () => {
    const loading = heading();
    const doc = docOf(loading);
    const frames: (() => void)[] = [];
    focusHeadingSoon(doc, (cb) => frames.push(cb));
    expect(doc.activeElement).toBe(loading);
    // The loading title unmounts (focus falls to the body) and the content h1 appears.
    const loaded = heading();
    loading.isConnected = false;
    doc.headings = [loaded];
    doc.activeElement = BODY;
    frames.shift()?.();
    expect(loaded.focus).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(loaded);
  });

  test("focus on the body while the focused h1 is still mounted is the visitor's: no refocus", () => {
    const h1 = heading();
    const doc = docOf(h1);
    const frames: (() => void)[] = [];
    focusHeadingSoon(doc, (cb) => frames.push(cb));
    // A click on plain text or blank space, or a focused control that unmounted.
    doc.activeElement = BODY;
    drain(frames);
    expect(h1.focus).toHaveBeenCalledTimes(1);
    expect(doc.activeElement).toBe(BODY);
  });

  test("a pointerdown or keydown ends the watch and removes its listeners", () => {
    for (const type of ["pointerdown", "keydown"]) {
      const loading = heading(false);
      const doc = docOf(loading);
      const frames: (() => void)[] = [];
      focusHeadingSoon(doc, (cb) => frames.push(cb));
      expect(doc.listeners.has(type)).toBe(true);
      doc.listeners.get(type)?.();
      expect(doc.listeners.size).toBe(0);
      loading.getClientRects = () => ({ length: 1 });
      drain(frames);
      expect(loading.focus).not.toHaveBeenCalled();
    }
  });

  test("cancel and the end of the budget remove the listeners", () => {
    const doc = docOf(heading(false));
    const frames: (() => void)[] = [];
    const cancel = focusHeadingSoon(doc, (cb) => frames.push(cb));
    cancel();
    expect(doc.listeners.size).toBe(0);
    const later = docOf(heading(false));
    focusHeadingSoon(later, (cb) => frames.push(cb));
    drain(frames);
    expect(later.listeners.size).toBe(0);
  });

  test("stops watching once the visitor moves focus somewhere else", () => {
    const doc = docOf(heading());
    const frames: (() => void)[] = [];
    focusHeadingSoon(doc, (cb) => frames.push(cb));
    doc.activeElement = { tag: "button" };
    expect(drain(frames)).toBe(1);
    expect(frames).toHaveLength(0);
  });

  test("gives up after exactly the frame budget with nothing left pending", () => {
    const frames: (() => void)[] = [];
    focusHeadingSoon(docOf(heading(false)), (cb) => frames.push(cb));
    expect(drain(frames)).toBe(FRAME_BUDGET);
    expect(frames).toHaveLength(0);
  });

  test("cancel stops the retries: a pending frame does nothing and schedules no more", () => {
    const h1 = heading(false);
    const frames: (() => void)[] = [];
    const cancel = focusHeadingSoon(docOf(h1), (cb) => frames.push(cb));
    cancel();
    h1.getClientRects = () => ({ length: 1 });
    expect(drain(frames)).toBe(1);
    expect(h1.focus).not.toHaveBeenCalled();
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
