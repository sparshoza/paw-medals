/** Minimal element shape so the trap logic is testable without a DOM. */
export type FocusableLike = {
  focus?: () => void;
  querySelectorAll?: (selector: string) => ArrayLike<FocusableLike>;
};

const FOCUSABLE =
  'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Where Tab should go inside a dialog. Returns the element to focus when the key would
 * leave the dialog (last to first, first to last), or null to let the browser move on.
 */
export function trapTarget(
  root: FocusableLike,
  active: unknown,
  shift: boolean,
): FocusableLike | null {
  const list = Array.from(root.querySelectorAll?.(FOCUSABLE) ?? []);
  const first = list[0];
  const last = list[list.length - 1];
  if (!first || !last) return null;
  if (shift && active === first) return last;
  if (!shift && active === last) return first;
  return null;
}
