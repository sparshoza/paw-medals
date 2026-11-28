import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { isWeb } from "../platform";
import { colour } from "./tokens";

const MAX_WIDTH = 480;

/**
 * Web only: a centred column, 480 px wide at most, on a flat navy backdrop. On native it
 * passes its children through, so the app fills the screen. `bare` lets the landing page fill
 * the window while keeping the same element tree, so navigating to and from `/` never
 * remounts the navigator.
 */
export function WebFrame({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  if (!isWeb()) return <>{children}</>;
  return (
    <View style={bare ? styles.fill : styles.backdrop} testID="web-frame">
      <View style={bare ? styles.fill : styles.column}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colour.navy, alignItems: "center" },
  column: { flex: 1, width: "100%", maxWidth: MAX_WIDTH, overflow: "hidden" },
});
