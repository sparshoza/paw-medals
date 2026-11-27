import { AccessibilityInfo } from "react-native";
import { isWeb } from "../platform";

let region: HTMLElement | null = null;

function webRegion(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  if (region && document.body.contains(region)) return region;
  const el = document.createElement("div");
  el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-atomic", "true");
  el.setAttribute("role", "status");
  el.style.cssText =
    "position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0";
  document.body.appendChild(el);
  region = el;
  return el;
}

/** Politely announce a message to assistive tech. */
export function announce(message: string): void {
  if (isWeb()) {
    const el = webRegion();
    if (!el) return;
    el.textContent = "";
    // A changed node is what triggers the announcement, so set the text on the next tick.
    setTimeout(() => {
      el.textContent = message;
    }, 30);
    return;
  }
  AccessibilityInfo.announceForAccessibility(message);
}
