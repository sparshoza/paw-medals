import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SurfaceProvider, surfaceText, useSurface } from "./context";
import { colour, radius, space } from "./tokens";

export type CardVariant = "cobalt" | "marigold" | "coral" | "white" | "navyRaised";

/** Text colours for whatever card (or ground) the caller sits on. */
export function useCardText(): { primary: string; muted: string } {
  return surfaceText(useSurface().surface);
}

/** Flat colour card: 24 radius, 18 padding, no shadow, never nested in another card. */
export function ColourCard({ variant, children }: { variant: CardVariant; children: ReactNode }) {
  return (
    <SurfaceProvider surface={variant} card>
      <View style={[styles.card, { backgroundColor: colour[variant] }, variant === "white" && styles.outlined]}>
        {children}
      </View>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: space.cardPadding },
  outlined: { borderWidth: 1, borderColor: colour.outline },
});
