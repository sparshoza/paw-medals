type HeadingLike = {
  setAttribute(name: string, value: string): void;
  focus(options?: { preventScroll?: boolean }): void;
  /** Empty for an element that is not rendered (it or an ancestor is display: none). */
  getClientRects(): { length: number };
  /** Web: an inactive tab stays rendered but inert; its heading is not the screen on show. */
  closest?(selector: string): unknown;
};
type DocLike = { querySelectorAll(selector: string): ArrayLike<HeadingLike> };

/**
 * How many frames to wait for the new screen to paint its heading before giving up: about two
 * seconds, since a screen visited for the first time loads its code chunk first.
 */
const FRAME_BUDGET = 120;

/**
 * Web: move focus to the screen's h1 so a keyboard or screen reader user starts at the top.
 * Tabs and stack screens stay mounted, so the document can hold several h1 elements. Hidden
 * tabs are not rendered, and a pushed screen comes after the one under it, so the last
 * rendered h1 outside an inert or hidden subtree is the screen on show.
 */
export function focusHeading(doc: DocLike | undefined): boolean {
  if (!doc) return false;
  const all = Array.from(doc.querySelectorAll("h1"));
  const shown = (h: HeadingLike) =>
    h.getClientRects().length > 0 && !h.closest?.('[inert], [aria-hidden="true"]');
  const h1 = all.reverse().find(shown);
  if (!h1) return false;
  // A heading is not focusable by default; -1 lets script focus it without adding a tab stop.
  h1.setAttribute("tabindex", "-1");
  h1.focus({ preventScroll: true });
  return true;
}

/** Focus the heading now; if the new screen has not painted it yet, retry on the next frames. */
export function focusHeadingSoon(doc: DocLike | undefined, raf: (cb: () => void) => unknown): void {
  let left = FRAME_BUDGET;
  const attempt = () => {
    if (focusHeading(doc)) return;
    left -= 1;
    if (left > 0) raf(attempt);
  };
  attempt();
}
