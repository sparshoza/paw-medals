import { Children, useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { announce } from "./a11y";
import { isWeb } from "../platform";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { SurfaceProvider } from "./context";
import { Alert, Info } from "./icons";
import { colour, radius, space } from "./tokens";

type Props = {
  kind: "info" | "demo" | "error";
  children: ReactNode;
  action?: { label: string; onPress(): void };
};

function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join("");
}

/**
 * A white card with an icon and one or two sentences. Errors are navy text with a coral
 * icon, never coral text. Demo notices start "In this demo" in their own copy.
 */
export function InlineNotice({ kind, children, action }: Props) {
  const isError = kind === "error";
  const spoken = isError ? textOf(children) : "";
  // role="alert" speaks on web when the notice appears; native needs an explicit announcement.
  useEffect(() => {
    if (spoken && !isWeb()) announce(spoken);
  }, [spoken]);
  return (
    <SurfaceProvider surface="white" card>
      <View
        accessibilityRole={isError ? "alert" : undefined}
        accessibilityLiveRegion={isError ? "polite" : undefined}
        style={[styles.card, isError && styles.errorBorder]}
      >
        <View style={styles.row}>
          {isError ? (
            <Alert size={24} colour={colour.coral} />
          ) : (
            <Info size={24} colour={colour.cobalt} />
          )}
          <View style={styles.body}>
            <AppText variant="body">{children}</AppText>
            {action ? <Button kind="text" label={action.label} onPress={action.onPress} /> : null}
          </View>
        </View>
      </View>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colour.white,
    borderRadius: radius.card,
    padding: space.cardPadding,
    borderWidth: 1,
    borderColor: colour.outline,
  },
  errorBorder: { borderWidth: 2, borderColor: colour.coral },
  row: { flexDirection: "row", gap: space.s12 },
  body: { flex: 1, gap: space.s8, alignItems: "flex-start" },
});
