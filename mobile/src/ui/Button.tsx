import { useId, useState } from "react";
import { isWeb } from "../platform";
import { Pressable, StyleSheet, View, type PressableStateCallbackType } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "./AppText";
import { focusColour, surfaceText, useSurface, type Surface } from "./context";
import { usePressFeedback } from "./motion";
import { colour, radius, size, space } from "./tokens";

export type ButtonKind = "primary" | "onCard" | "secondary" | "text";

type Props = {
  kind: ButtonKind;
  label: string;
  pendingLabel?: string;
  pending?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onPress(): void;
  /** 56 px tall. Primary defaults to tall; the others are 48. */
  tall?: boolean;
  /** A text button in a list of links sits on the gutter instead of centred in the row. */
  align?: "center" | "start";
  /**
   * The disabled reason goes below the button in a 20 px line that is always there (empty while
   * the button works), so nothing moves when it is disabled. Not for pinned action areas, where
   * below would be the screen edge.
   */
  reasonBelow?: boolean;
};

type Look = { bg: string; fg: string; deeper: string; border?: string; underline?: boolean };

function filled(bg: string, fg: string, deeper: string): Look {
  return { bg, fg, deeper };
}

/** Colour follows the surface the button sits on (DESIGN.md Buttons). */
export function buttonLook(kind: ButtonKind, surface: Surface): Look {
  const text = surfaceText(surface).primary;
  if (kind === "secondary") {
    // Pressed shade stays dark on dark grounds: white text on tintLight would be about 1.2:1.
    const deeper: Record<Surface, string> = {
      navy: colour.navyRaised,
      navyRaised: colour.navy,
      cobalt: colour.cobaltDeep,
      coral: colour.coral,
      marigold: colour.stampEmpty,
      white: colour.tintLight,
      light: colour.tintLight,
    };
    return { bg: "transparent", fg: text, deeper: deeper[surface], border: text };
  }
  if (kind === "text") {
    const link = surface === "light" || surface === "white" ? colour.cobalt : text;
    return { bg: "transparent", fg: link, deeper: "transparent", underline: true };
  }
  const onCard = kind === "onCard";
  switch (surface) {
    case "cobalt":
      return onCard
        ? filled(colour.white, colour.cobalt, colour.tintLight)
        : filled(colour.navy, colour.white, colour.navyRaised);
    case "coral":
      return filled(colour.white, colour.coral, colour.tintLight);
    case "marigold":
      return onCard
        ? filled(colour.white, colour.navy, colour.tintLight)
        : filled(colour.navy, colour.white, colour.navyRaised);
    case "navy":
    case "navyRaised":
      return filled(colour.white, colour.navy, colour.tintLight);
    case "white":
    case "light":
      return filled(colour.cobalt, colour.white, colour.cobaltDeep);
  }
}

export function Button({
  kind,
  label,
  pendingLabel,
  pending = false,
  disabled = false,
  disabledReason,
  onPress,
  tall,
  align = "center",
  reasonBelow = false,
}: Props) {
  const { surface, card } = useSurface();
  const press = usePressFeedback();
  const [focused, setFocused] = useState(false);
  const look = buttonLook(kind, surface);
  const inactive = disabled || pending;
  const height = (tall ?? kind === "primary") ? size.buttonPrimary : size.button;
  const shownLabel = pending && pendingLabel ? pendingLabel : label;
  const muted = surfaceText(surface).muted;
  const reasonId = `button-reason-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const showReason = disabled && !pending && !!disabledReason;

  const pressableStyle = (state: PressableStateCallbackType) => {
    const hovered = (state as { hovered?: boolean }).hovered === true;
    return [
      styles.base,
      align === "start" && styles.start,
      {
        minHeight: height,
        borderRadius: card ? radius.buttonOnCard : radius.button,
        backgroundColor: !inactive && (state.pressed || hovered) ? look.deeper : look.bg,
        borderWidth: look.border ? 1.5 : 0,
        borderColor: look.border,
        opacity: disabled ? 0.5 : 1,
      },
      focused && {
        outlineStyle: "solid" as const,
        outlineWidth: size.focusRing,
        outlineOffset: size.focusOffset,
        outlineColor: focusColour(surface),
      },
    ];
  };

  // By default the reason sits above the button: in a pinned action area, below would be the
  // screen edge. Either way it is linked to the button for screen readers.
  const reasonText = showReason ? (
    <AppText variant="small" style={{ color: muted }} nativeID={reasonId}>
      {disabledReason}
    </AppText>
  ) : null;
  const reasonAbove = !reasonBelow && reasonText ? <View style={styles.reason}>{reasonText}</View> : null;
  const reasonSlot = reasonBelow ? (
    <View testID="button-reason-slot" style={styles.reasonSlot}>
      {reasonText}
    </View>
  ) : null;

  return (
    <View>
      {reasonAbove}
      <Animated.View style={press.style}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shownLabel}
          accessibilityState={{ disabled: inactive, busy: pending }}
          aria-describedby={showReason ? reasonId : undefined}
          disabled={inactive}
          onPress={onPress}
          onPressIn={press.onPressIn}
          onPressOut={press.onPressOut}
          onFocus={(e) => {
            // Ring for keyboard focus only (web). Pointer focus shows no ring.
            const target = e.target as unknown as { matches?: (s: string) => boolean };
            setFocused(isWeb() && (target.matches?.(":focus-visible") ?? true));
          }}
          onBlur={() => setFocused(false)}
          style={pressableStyle}
        >
          <AppText
            variant="bodyStrong"
            style={{
              color: look.fg,
              textDecorationLine: look.underline ? "underline" : "none",
              // Centred, so a label that wraps stays centred; a link on the gutter stays at the start.
              textAlign: align === "start" ? "left" : "center",
            }}
          >
            {shownLabel}
          </AppText>
        </Pressable>
      </Animated.View>
      {reasonSlot}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.s20,
    paddingVertical: space.s8,
  },
  start: { alignItems: "flex-start", paddingHorizontal: 0, alignSelf: "flex-start" },
  reason: { marginBottom: space.s8 },
  reasonSlot: { height: space.s20, marginTop: space.s4 },
});
