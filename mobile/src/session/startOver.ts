import { router, type Href } from "expo-router";

/**
 * Leaves for `href` with nothing stacked underneath. A plain replace swaps only the top screen,
 * so a live run below About would stay mounted and keep sending with the next session's token.
 */
export function startOverAt(href: Href): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace(href);
}
