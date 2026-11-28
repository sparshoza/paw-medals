import type { ComponentType } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Check, Cross, Dot, Pause, type IconProps } from "./icons";
import { colour, radius, space } from "./tokens";

export type Status = "ranked" | "held" | "heldForLook" | "leftOut" | "open";

const CONFIG: Record<
  Status,
  { text: string; Icon: ComponentType<IconProps>; bg: string; fg: string }
> = {
  ranked: { text: "Ranked", Icon: Check, bg: colour.cobalt, fg: colour.white },
  held: { text: "Held", Icon: Pause, bg: colour.yellow, fg: colour.navy },
  heldForLook: { text: "Held for a look", Icon: Pause, bg: colour.yellow, fg: colour.navy },
  leftOut: { text: "Left out", Icon: Cross, bg: colour.tintLight, fg: colour.navy },
  open: { text: "Open", Icon: Dot, bg: colour.tintLight, fg: colour.navy },
};

/** Status is always an icon plus words; the fill is never the signal. */
export function StatusChip({ status }: { status: Status }) {
  const { text, Icon, bg, fg } = CONFIG[status];
  return (
    <View accessible accessibilityLabel={text} style={[styles.chip, { backgroundColor: bg }]}>
      <Icon size={18} colour={fg} />
      <AppText variant="label" style={{ color: fg }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space.s4 + 2,
    borderRadius: radius.chip,
    paddingHorizontal: space.s12,
    paddingVertical: space.s4,
  },
});
