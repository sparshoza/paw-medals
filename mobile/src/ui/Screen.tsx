import type { ReactNode } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { AppText } from "./AppText";
import { SurfaceProvider } from "./context";
import { colour, space } from "./tokens";

type Props = {
  ground: "light" | "navy";
  title?: string;
  /** The sticky action area, kept inside thumb reach. */
  bottom?: ReactNode;
  scroll?: boolean;
  /** Content grows to fill the screen, so one flexible child (a route drawing) takes what is left. */
  fill?: boolean;
  children: ReactNode;
};

/** Below this height, or above this text scale, a pinned action area would hide the content. */
const PIN_MIN_HEIGHT = 600;
const PIN_MAX_FONT_SCALE = 1.3;

/** Whether the bottom area can stay pinned: a short or zoomed screen scrolls it with the content. */
export function canPin(height: number, fontScale: number): boolean {
  return height >= PIN_MIN_HEIGHT && fontScale <= PIN_MAX_FONT_SCALE;
}

/** Ground, safe area, 20 px gutter, status bar style and an optional sticky bottom area. */
export function Screen({ ground, title, bottom, scroll = true, fill = false, children }: Props) {
  const { height, fontScale } = useWindowDimensions();
  const pinned = bottom ? canPin(height, fontScale) : false;
  const content = (
    <>
      {title ? (
        <AppText variant="h2" role="heading" level={1} style={styles.title}>
          {title}
        </AppText>
      ) : null}
      {children}
      {bottom && !pinned ? <View style={styles.inline}>{bottom}</View> : null}
    </>
  );
  return (
    <SurfaceProvider surface={ground}>
      <SafeAreaView style={[styles.root, { backgroundColor: colour[ground] }]}>
        <StatusBar style={ground === "navy" ? "light" : "dark"} />
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.content, fill && styles.grow]}
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.content]}>{content}</View>
        )}
        {bottom && pinned ? <View style={styles.bottom}>{bottom}</View> : null}
      </SafeAreaView>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  content: { paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s24, gap: space.cardGap },
  title: { marginBottom: space.s8 },
  inline: { marginTop: space.s12 },
  bottom: { paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s12 },
});
