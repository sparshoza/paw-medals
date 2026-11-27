import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, Stack, usePathname } from "expo-router";
import { isWeb } from "../platform";
import { requiresSession } from "../session/guard";
import { useSession } from "../session/session";
import { announce } from "./a11y";
import { DemoBanner } from "./DemoBanner";
import { focusHeading } from "./routeFocus";
import { routeTitle } from "./routeTitles";
import { colour } from "./tokens";
import { WebFrame } from "./WebFrame";

/** Moves focus to the h1 on web and announces the title on native whenever the route changes. */
function useRouteAnnouncement(pathname: string) {
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (isWeb()) {
      // After the new screen has painted its heading.
      const t = setTimeout(() => {
        focusHeading((globalThis as { document?: Parameters<typeof focusHeading>[0] }).document);
      }, 0);
      return () => clearTimeout(t);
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
        <Stack screenOptions={{ headerShown: false }} />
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
