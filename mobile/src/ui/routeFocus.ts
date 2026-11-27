type HeadingLike = {
  setAttribute(name: string, value: string): void;
  focus(options?: { preventScroll?: boolean }): void;
  /** Empty for an element that is not rendered (it or an ancestor is display: none). */
  getClientRects(): { length: number };
  /** Web: an inactive tab stays rendered but inert; its heading is not the screen on show. */
  closest?(selector: string): unknown;
};
type DocLike = {
  querySelectorAll(selector: string): ArrayLike<HeadingLike>;
  activeElement?: unknown;
  body?: unknown;
};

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
 * again whenever focus falls back to the body (the focused loading title was replaced by the
 * loaded screen's h1). Stops early once the visitor moves focus elsewhere. Returns a cancel.
 */
export function focusHeadingSoon(doc: DocLike | undefined, raf: (cb: () => void) => unknown): () => void {
  let left = FRAME_BUDGET;
  let cancelled = false;
  let focused: HeadingLike | null = null;
  const attempt = () => {
    if (cancelled || !doc) return;
    const active = doc.activeElement;
    const lost = active === undefined || active === null || active === doc.body;
    if (focused && active !== focused && !lost) return;
    if (!focused || lost) focused = focusHeading(doc) ?? focused;
    if (left > 0) {
      left -= 1;
      raf(attempt);
    }
  };
  attempt();
  return () => {
    cancelled = true;
  };
}
