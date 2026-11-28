type HeadingLike = {
  setAttribute(name: string, value: string): void;
  focus(options?: { preventScroll?: boolean }): void;
  /** Empty for an element that is not rendered (it or an ancestor is display: none). */
  getClientRects(): { length: number };
  /** Web: an inactive tab stays rendered but inert; its heading is not the screen on show. */
  closest?(selector: string): unknown;
  /** False once the element has left the document (a loading title replaced by the content). */
  isConnected?: boolean;
};
type DocLike = {
  querySelectorAll(selector: string): ArrayLike<HeadingLike>;
  activeElement?: unknown;
  body?: unknown;
  addEventListener?(type: string, listener: () => void, capture: boolean): void;
  removeEventListener?(type: string, listener: () => void, capture: boolean): void;
};

/** Any of these means the visitor has started using the page: the watch ends at once. */
const VISITOR_EVENTS = ["pointerdown", "keydown"] as const;

/**
 * How many frames route focus keeps working after a route change: about five seconds. A screen
 * visited for the first time loads its code chunk, and a screen that loads data swaps its loading
 * title for the real heading, so the first heading found may unmount.
 */
export const FRAME_BUDGET = 300;

/**
 * Web: move focus to the screen's h1 so a keyboard or screen reader user starts at the top.
 * Tabs and stack screens stay mounted, so the document can hold several h1 elements. Hidden
 * tabs are not rendered, and a pushed screen comes after the one under it, so the last
 * rendered h1 outside an inert or hidden subtree is the screen on show. Returns the heading.
 */
export function focusHeading(doc: DocLike | undefined): HeadingLike | null {
  if (!doc) return null;
  const all = Array.from(doc.querySelectorAll("h1"));
  const shown = (h: HeadingLike) =>
    h.getClientRects().length > 0 && !h.closest?.('[inert], [aria-hidden="true"]');
  const h1 = all.reverse().find(shown);
  if (!h1) return null;
  // A heading is not focusable by default; -1 lets script focus it without adding a tab stop.
  h1.setAttribute("tabindex", "-1");
  h1.focus({ preventScroll: true });
  return h1;
}

/**
 * Focus the heading now and keep watching for the frame budget: until a heading appears, and
 * again if the heading it focused leaves the document (a loading title replaced by the loaded
 * screen's h1). Focus that merely falls to the body while that heading is still mounted (a click
 * on blank space, a control that unmounted) is left alone. The first pointerdown or keydown, or
 * focus moving to another element, ends the watch. Returns a cancel.
 */
export function focusHeadingSoon(doc: DocLike | undefined, raf: (cb: () => void) => unknown): () => void {
  let left = FRAME_BUDGET;
  let done = false;
  let focused: HeadingLike | null = null;
  const stop = () => {
    if (done) return;
    done = true;
    for (const type of VISITOR_EVENTS) doc?.removeEventListener?.(type, stop, true);
  };
  for (const type of VISITOR_EVENTS) doc?.addEventListener?.(type, stop, true);
  const attempt = () => {
    if (done || !doc) return;
    const active = doc.activeElement;
    const atBody = active === undefined || active === null || active === doc.body;
    if (focused && focused.isConnected !== false && active !== focused && !atBody) {
      stop();
      return;
    }
    if (!focused || focused.isConnected === false) focused = focusHeading(doc);
    if (left > 0) {
      left -= 1;
      raf(attempt);
    } else {
      stop();
    }
  };
  attempt();
  return stop;
}
