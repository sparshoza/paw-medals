import type { ReactNode } from "react";
import { StyleSheet, Text, type StyleProp, type TextStyle } from "react-native";
import { surfaceText, useSurface } from "./context";
import { colour as palette, type, type TypeName, type ColourName } from "./tokens";

type Props = {
  variant: TypeName;
  colour?: ColourName;
  role?: "heading";
  /** Heading level, when it differs from the variant default. */
  level?: 1 | 2 | 3;
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  testID?: string;
  accessibilityLabel?: string;
  /** Becomes the DOM id on web, so a field can point at this text with aria-describedby. */
  nativeID?: string;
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
  level,
  children,
  style,
  numberOfLines,
  testID,
  accessibilityLabel,
  nativeID,
}: Props) {
  const { surface } = useSurface();
  const color = colour ? palette[colour] : surfaceText(surface).primary;
  const capped = variant === "display" || variant === "displayXL";
  return (
    <Text
      testID={testID}
      nativeID={nativeID}
      accessibilityRole={role === "heading" ? "header" : undefined}
      aria-level={role === "heading" ? (level ?? LEVEL[variant] ?? 2) : undefined}
      accessibilityLabel={accessibilityLabel}
      maxFontSizeMultiplier={capped ? 1.3 : undefined}
      numberOfLines={numberOfLines}
      style={StyleSheet.flatten([type[variant], { color }, style])}
    >
      {children}
    </Text>
  );
}
