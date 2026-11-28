import { useState } from "react";
import { Linking, Pressable, StyleSheet } from "react-native";
import { isWeb } from "../platform";
import { AppText } from "./AppText";
import { focusColour, useSurface } from "./context";
import { size } from "./tokens";

/** A text link to another site. Opens a new tab on web and the system browser on native. */
export function ExternalLink({ label, url }: { label: string; url: string }) {
  const { surface } = useSurface();
  const [focused, setFocused] = useState(false);
  const light = surface === "light" || surface === "white";
  const open = () => {
    const g = globalThis as { open?: (u: string, t: string, f: string) => unknown };
    if (isWeb() && g.open) g.open(url, "_blank", "noopener,noreferrer");
    else void Linking.openURL(url).catch(() => {});
  };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={open}
      onFocus={() => setFocused(isWeb())}
      onBlur={() => setFocused(false)}
      style={[
        styles.link,
        focused && {
          outlineStyle: "solid" as const,
          outlineWidth: size.focusRing,
          outlineOffset: size.focusOffset,
          outlineColor: focusColour(surface),
        },
      ]}
    >
      <AppText
        variant="bodyStrong"
        colour={light ? "cobalt" : "white"}
        style={styles.underline}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
});
