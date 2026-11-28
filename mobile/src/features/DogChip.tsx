import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { components } from "../api/schema";
import { DogIllustration } from "../art/DogIllustration";
import type { Division } from "../domain/dogs";
import { AppText } from "../ui/AppText";
import { SurfaceProvider } from "../ui/context";
import { colour, radius, size, space } from "../ui/tokens";

type DogOut = components["schemas"]["DogOut"];

/**
 * The active dog: illustration, name, division and a Senior tag. The name has no line limit,
 * so a long one wraps at large text sizes instead of being cut.
 */
export function DogChip({ dog, onPress }: { dog: DogOut; onPress?(): void }) {
  const [focused, setFocused] = useState(false);
  const label = `${dog.name}, ${dog.division}${dog.senior ? ", senior" : ""}`;
  return (
    <SurfaceProvider surface="white" card>
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={onPress ? `${label}. Switch dog` : label}
        disabled={!onPress}
        onPress={onPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.chip, focused && styles.focus]}
      >
        <View style={styles.art}>
          <DogIllustration division={dog.division as Division} senior={dog.senior} size={48} ground="cobalt" />
        </View>
        <View style={styles.text}>
          <AppText variant="bodyStrong">{dog.name}</AppText>
          <View style={styles.meta}>
            <AppText variant="small" colour="inkMuted">
              {dog.division}
            </AppText>
            {dog.senior ? (
              <View style={styles.tag}>
                <AppText variant="small" colour="navy">
                  Senior
                </AppText>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space.s12,
    minHeight: size.touch + space.s8,
    padding: space.s8,
    paddingRight: space.s14,
    backgroundColor: colour.white,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: colour.outline,
  },
  focus: {
    outlineStyle: "solid",
    outlineWidth: size.focusRing,
    outlineOffset: size.focusOffset,
    outlineColor: colour.cobalt,
  },
  art: { borderRadius: radius.buttonOnCard, overflow: "hidden" },
  text: { flexShrink: 1, gap: 2 },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.s8 },
  tag: {
    backgroundColor: colour.tintLight,
    borderRadius: radius.chip,
    paddingHorizontal: space.s8,
    paddingVertical: 2,
  },
});
