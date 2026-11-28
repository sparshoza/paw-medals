import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, Stack, usePathname } from "expo-router";
import { isWeb } from "../platform";
import { requiresSession } from "../session/guard";
import { useSession } from "../session/session";
import { announce } from "./a11y";
import { DemoBanner } from "./DemoBanner";
import { focusHeadingSoon } from "./routeFocus";
import { ROUTE_TITLES, routeTitle } from "./routeTitles";
import { colour } from "./tokens";
import { WebFrame } from "./WebFrame";

/** Props that take a blocked screen out of tab order and out of screen readers. */
export function hiddenWhenBlocked(blocked: boolean, web: boolean): Record<string, unknown> {
  if (!blocked) return {};
  return web
    ? { "aria-hidden": true, inert: true }
    : { importantForAccessibility: "no-hide-descendants", accessibilityElementsHidden: true };
}

/** Moves focus to the h1 on web and announces the title on native whenever the route changes. */
function useRouteAnnouncement(pathname: string) {
  const last = useRef(pathname);
  // Web: the tab title names the screen too (WCAG 2.4.2), from the same route titles.
  useEffect(() => {
    if (!isWeb()) return;
    const doc = (globalThis as { document?: { title: string } }).document;
    if (!doc) return;
    const title = routeTitle(pathname);
    doc.title = !title || title === ROUTE_TITLES["/"] ? ROUTE_TITLES["/"] : `${title}, ${ROUTE_TITLES["/"]}`;
  }, [pathname]);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (isWeb()) {
      // After the new screen has painted its heading.
      let cancel: (() => void) | undefined;
      const t = setTimeout(() => {
        const g = globalThis as {
          document?: Parameters<typeof focusHeadingSoon>[0];
          requestAnimationFrame?: (cb: () => void) => unknown;
        };
        cancel = focusHeadingSoon(g.document, (cb) => (g.requestAnimationFrame ?? setTimeout)(cb));
      }, 0);
      // The next route change (or unmount) ends this one's watch, so two never fight over focus.
      return () => {
        clearTimeout(t);
        cancel?.();
      };
    }
    const title = routeTitle(pathname);
    if (title) announce(title);
  }, [pathname]);
}

/**
 * Everything inside the providers: the session guard, the web frame and demo banner, route
 * focus, and the stack. The stack stays mounted on every route so navigation state survives.
 */
export function AppShell() {
  const { session, ready } = useSession();
  const pathname = usePathname();
  const guarded = requiresSession(pathname);
  const blocked = guarded && (!ready || !session);
  // Wait for storage: a session that is only stored must not bounce a reload to the landing.
  const leave = ready && !session && guarded;
  const web = isWeb();

  useRouteAnnouncement(pathname);

  return (
    <WebFrame bare={pathname === "/"}>
      {web && pathname !== "/" ? <DemoBanner /> : null}
      <View style={styles.flex}>
        <View style={styles.flex} {...hiddenWhenBlocked(blocked, web)}>
          <Stack screenOptions={{ headerShown: false }} />
        </View>
        {leave ? <Redirect href="/" /> : null}
        {blocked ? <View style={styles.cover} pointerEvents="auto" accessible={false} /> : null}
      </View>
    </WebFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Hides a guarded screen while the session is read or the redirect to the landing runs.
  cover: { ...StyleSheet.absoluteFill, backgroundColor: colour.navy },
});
