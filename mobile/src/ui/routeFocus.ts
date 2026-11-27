type HeadingLike = {
  setAttribute(name: string, value: string): void;
  focus(options?: { preventScroll?: boolean }): void;
};
type DocLike = { querySelector(selector: string): HeadingLike | null };

/** Web: move focus to the screen's h1 so a keyboard or screen reader user starts at the top. */
export function focusHeading(doc: DocLike | undefined): boolean {
  const h1 = doc?.querySelector("h1");
  if (!h1) return false;
  // A heading is not focusable by default; -1 lets script focus it without adding a tab stop.
  h1.setAttribute("tabindex", "-1");
  h1.focus({ preventScroll: true });
  return true;
}

/** Focus the heading now; if the new screen has not painted it yet, try once more next frame. */
export function focusHeadingSoon(
  doc: DocLike | undefined,
  raf: (cb: () => void) => unknown,
): void {
  if (!focusHeading(doc)) raf(() => void focusHeading(doc));
}
