import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Link } from "expo-router";
import { AppText } from "./AppText";
import { SurfaceProvider } from "./context";
import { colour, size, space } from "./tokens";

/** A slim navy strip above the tabs, web only: the data is synthetic and About says more. */
export function DemoBanner() {
  const [focused, setFocused] = useState(false);
  return (
    <SurfaceProvider surface="navy">
      <View style={styles.strip}>
        <AppText variant="small">Demo with synthetic data</AppText>
        <Link href="/about" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="About"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={[
              styles.link,
              focused && {
                outlineStyle: "solid" as const,
                outlineWidth: size.focusRing,
                outlineOffset: size.focusOffset,
                outlineColor: colour.yellow,
              },
            ]}
          >
            <AppText variant="small" style={styles.linkText}>
              About
            </AppText>
          </Pressable>
        </Link>
      </View>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  strip: {
    backgroundColor: colour.navy,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.gutter,
    minHeight: size.touch,
    borderBottomWidth: 1,
    borderBottomColor: colour.navyRaised,
  },
  link: { minHeight: size.touch, minWidth: size.touch, justifyContent: "center", alignItems: "flex-end" },
  linkText: { textDecorationLine: "underline" },
});
