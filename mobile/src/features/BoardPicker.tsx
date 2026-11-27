import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import type { Board } from "../domain/race";
import { AppText } from "../ui/AppText";
import { colour, radius, size, space } from "../ui/tokens";

type Props = { boards: Board[]; value: Board; onChange(b: Board): void };

export function boardName(board: Board): string {
  return `${board.charAt(0).toUpperCase()}${board.slice(1)}`;
}

/**
 * A horizontally scrolling segmented row. Selected is navy with white text, the others white
 * with navy text and an outline. Arrow keys move the selection on web, one tab stop for the row.
 */
export function BoardPicker({ boards, value, onChange }: Props) {
  const tabs = useRef<({ focus?: () => void } | null)[]>([]);
  const [focused, setFocused] = useState<number | null>(null);
  const selectedIndex = Math.max(0, boards.indexOf(value));
  const scroller = useRef<ScrollViewInstance>(null);
  const offsets = useRef<Record<string, { x: number; width: number }>>({});

  // Keep the selected tab visible, with a little of its neighbour showing.
  useEffect(() => {
    const at = offsets.current[value];
    if (at) scroller.current?.scrollTo({ x: Math.max(0, at.x - space.s20), animated: false });
  }, [value]);

  function move(to: number) {
    const next = boards[to];
    if (next === undefined) return;
    onChange(next);
    tabs.current[to]?.focus?.();
  }

  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
      accessibilityLabel="Leaderboard"
    >
      {boards.map((board, index) => {
        const selected = board === value;
        return (
          <Pressable
            key={board}
            ref={(el) => {
              tabs.current[index] = el as unknown as { focus?: () => void } | null;
            }}
            accessibilityRole="tab"
            accessibilityLabel={boardName(board)}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => onChange(board)}
            onLayout={(e) => {
              offsets.current[board] = { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width };
            }}
            onFocus={(e) => {
              // Ring for keyboard focus only: a pointer press focuses the tab too.
              const target = e.target as unknown as { matches?: (s: string) => boolean };
              if (target.matches?.(":focus-visible") ?? true) setFocused(index);
            }}
            onBlur={() => setFocused((i) => (i === index ? null : i))}
            tabIndex={index === selectedIndex ? 0 : -1}
            {...{
              onKeyDown: (e: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
                const key = e.nativeEvent.key;
                if (key === "ArrowRight" || key === "ArrowDown") {
                  e.preventDefault?.();
                  move(Math.min(index + 1, boards.length - 1));
                } else if (key === "ArrowLeft" || key === "ArrowUp") {
                  e.preventDefault?.();
                  move(Math.max(index - 1, 0));
                } else if (key === "Home") {
                  e.preventDefault?.();
                  move(0);
                } else if (key === "End") {
                  e.preventDefault?.();
                  move(boards.length - 1);
                }
              },
            }}
            style={[
              styles.tab,
              selected ? styles.selected : styles.idle,
              focused === index && styles.focus,
            ]}
          >
            <View>
              <AppText variant="label" colour={selected ? "white" : "navy"}>
                {boardName(board)}
              </AppText>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.s8, paddingVertical: space.s4 },
  tab: {
    minHeight: size.touch,
    paddingHorizontal: space.s18,
    justifyContent: "center",
    borderRadius: radius.chip,
    borderWidth: 1.5,
  },
  selected: { backgroundColor: colour.navy, borderColor: colour.navy },
  idle: { backgroundColor: colour.white, borderColor: colour.outline },
  focus: {
    outlineStyle: "solid",
    outlineWidth: size.focusRing,
    outlineOffset: size.focusOffset,
    outlineColor: colour.cobalt,
  },
});
