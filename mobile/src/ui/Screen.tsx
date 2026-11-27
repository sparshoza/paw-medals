import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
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
  children: ReactNode;
};

/** Ground, safe area, 20 px gutter, status bar style and an optional sticky bottom area. */
export function Screen({ ground, title, bottom, scroll = true, children }: Props) {
  const content = (
    <>
      {title ? (
        <AppText variant="h2" role="heading" level={1} style={styles.title}>
          {title}
        </AppText>
      ) : null}
      {children}
    </>
  );
  return (
    <SurfaceProvider surface={ground}>
      <SafeAreaView style={[styles.root, { backgroundColor: colour[ground] }]}>
        <StatusBar style={ground === "navy" ? "light" : "dark"} />
        {scroll ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.content]}>{content}</View>
        )}
        {bottom ? <View style={styles.bottom}>{bottom}</View> : null}
      </SafeAreaView>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s24, gap: space.cardGap },
  title: { marginBottom: space.s8 },
  bottom: { paddingHorizontal: space.gutter, paddingTop: space.s12, paddingBottom: space.s12 },
});
