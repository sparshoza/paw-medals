import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { surfaceText, useSurface } from "./context";
import { colour as palette, type, type TypeName, type ColourName } from "./tokens";

type Props = {
  variant: TypeName;
  colour?: ColourName;
  role?: "heading";
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  testID?: string;
  accessibilityLabel?: string;
};

const LEVEL: Partial<Record<TypeName, number>> = {
  displayXL: 1,
  display: 1,
  h1: 1,
  h2: 2,
  h3: 3,
};

/** The one text component. Colour defaults to the primary text of the surface it sits on. */
export function AppText({
  variant,
  colour,
  role,
  children,
  style,
  numberOfLines,
  testID,
  accessibilityLabel,
}: Props) {
  const { surface } = useSurface();
  const color = colour ? palette[colour] : surfaceText(surface).primary;
  const capped = variant === "display" || variant === "displayXL";
  return (
    <Text
      testID={testID}
      accessibilityRole={role === "heading" ? "header" : undefined}
      aria-level={role === "heading" ? (LEVEL[variant] ?? 2) : undefined}
      accessibilityLabel={accessibilityLabel}
      maxFontSizeMultiplier={capped ? 1.3 : undefined}
      numberOfLines={numberOfLines}
      style={StyleSheet.flatten([type[variant], { color }, style])}
    >
      {children}
    </Text>
  );
}
