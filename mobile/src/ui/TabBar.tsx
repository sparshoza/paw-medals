import { useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Tabs } from "expo-router";
import { isWeb } from "../platform";
import { AppText } from "./AppText";
import { Flag, House, Paw, type IconProps } from "./icons";
import { usePressFeedback } from "./motion";
import { colour, size, space } from "./tokens";

export type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const TABS: Record<string, { label: string; Icon: (p: IconProps) => React.JSX.Element }> = {
  home: { label: "Home", Icon: House },
  race: { label: "Race", Icon: Flag },
  dog: { label: "Dog", Icon: Paw },
};

function TabItem({
  label,
  Icon,
  selected,
  onPress,
}: {
  label: string;
  Icon: (p: IconProps) => React.JSX.Element;
  selected: boolean;
  onPress(): void;
}) {
  const press = usePressFeedback();
  const [focused, setFocused] = useState(false);
  const tint = selected ? colour.navy : colour.inkMuted;
  return (
    <Animated.View style={[styles.itemWrap, press.style]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        aria-selected={selected}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        onFocus={(e) => {
          const target = e.target as unknown as { matches?: (s: string) => boolean };
          setFocused(isWeb() && (target.matches?.(":focus-visible") ?? true));
        }}
        onBlur={() => setFocused(false)}
        style={[
          styles.item,
          focused && {
            outlineStyle: "solid" as const,
            outlineWidth: size.focusRing,
            outlineOffset: -size.focusRing,
            outlineColor: colour.cobalt,
          },
        ]}
      >
        {/* The bar is the selected cue beside the navy icon and label, so it is not colour alone. */}
        <View style={[styles.bar, { backgroundColor: selected ? colour.navy : "transparent" }]} />
        <Icon size={24} colour={tint} />
        <AppText variant="label" colour={selected ? "navy" : "inkMuted"}>
          {label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

/** White bar, outline top border, three items: house, flag, paw. */
export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: TabBarProps) {
  return (
    <View role="tablist" style={[styles.bar_, { paddingBottom: insets.bottom }]}>
      {state.routes.map((route, index) => {
        const def = TABS[route.name];
        if (!def) return null;
        const selected = index === state.index;
        const descriptor = descriptors[route.key];
        return (
          <TabItem
            key={route.key}
            label={descriptor?.options.title ?? def.label}
            Icon={def.Icon}
            selected={selected}
            onPress={() => {
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!selected && !event.defaultPrevented) navigateToTab(route.key);
            }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar_: {
    flexDirection: "row",
    backgroundColor: colour.white,
    borderTopWidth: 1,
    borderTopColor: colour.outline,
  },
  itemWrap: { flex: 1 },
  item: {
    minHeight: size.tabBar,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s4,
    paddingBottom: space.s8,
  },
  bar: { position: "absolute", top: 0, left: space.s20, right: space.s20, height: 3 },
});
