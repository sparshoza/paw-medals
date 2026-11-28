import { View, type DimensionValue } from "react-native";
import { useSurface } from "./context";
import { colour, radius } from "./tokens";

/** Static loading block in the final layout: tintLight on light, navyRaised on navy. No shimmer. */
export function PlaceholderBlock({
  height,
  width = "100%",
}: {
  height: number;
  width?: DimensionValue;
}) {
  const { surface } = useSurface();
  const dark = surface === "navy" || surface === "navyRaised";
  return (
    <View
      accessible={false}
      importantForAccessibility="no"
      style={{
        height,
        width,
        borderRadius: radius.input,
        backgroundColor: dark ? colour.navyRaised : colour.tintLight,
      }}
    />
  );
}
