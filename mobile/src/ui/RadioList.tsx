import { Fragment, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { surfaceText, useSurface } from "./context";
import { colour, radius, size, space } from "./tokens";

type Option<T extends string> = {
  value: T;
  title: string;
  note?: string;
  disabled?: boolean;
  disabledNote?: string;
};

type Props<T extends string> = {
  options: Option<T>[];
  value: T | null;
  onChange(v: T): void;
  label: string;
  groups?: { heading: string; from: number }[];
};

/** Single choice. The whole row is the target; arrow keys move the choice on web. */
export function RadioList<T extends string>({ options, value, onChange, label, groups }: Props<T>) {
  const { surface } = useSurface();
  const mutedColour = surfaceText(surface).muted;
  const rows = useRef<({ focus?: () => void } | null)[]>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const selectedIndex = options.findIndex((o) => o.value === value && !o.disabled);
  const stopIndex = selectedIndex >= 0 ? selectedIndex : options.findIndex((o) => !o.disabled);

  function move(from: number, step: 1 | -1) {
    for (let i = from + step; i >= 0 && i < options.length; i += step) {
      const next = options[i];
      if (next && !next.disabled) {
        onChange(next.value);
        rows.current[i]?.focus?.();
        return;
      }
    }
  }

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.list}>
      {options.map((option, index) => {
        const selected = option.value === value;
        const heading = groups?.find((g) => g.from === index);
        const keyProps = {
          onKeyDown: (e: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
            const key = e.nativeEvent.key;
            if (key === "ArrowDown" || key === "ArrowRight") {
              e.preventDefault?.();
              move(index, 1);
            } else if (key === "ArrowUp" || key === "ArrowLeft") {
              e.preventDefault?.();
              move(index, -1);
            }
          },
        };
        return (
          <Fragment key={option.value}>
            {heading ? (
              <View style={index > 0 ? styles.groupGap : undefined}>
                <AppText variant="label" role="heading" style={{ color: mutedColour }}>
                  {heading.heading}
                </AppText>
              </View>
            ) : null}
            <Pressable
              ref={(el) => {
                rows.current[index] = el as unknown as { focus?: () => void } | null;
              }}
              accessibilityRole="radio"
              accessibilityLabel={[option.title, option.note, option.disabled ? option.disabledNote : undefined]
                .filter(Boolean)
                .join(". ")}
              accessibilityState={{ checked: selected, disabled: option.disabled === true }}
              aria-checked={selected}
              disabled={option.disabled}
              onPress={() => {
                if (!option.disabled) onChange(option.value);
              }}
              onFocus={() => setFocusedIndex(index)}
              onBlur={() => setFocusedIndex((i) => (i === index ? null : i))}
              tabIndex={index === stopIndex ? 0 : -1}
              {...keyProps}
              style={[
                styles.row,
                selected && styles.rowSelected,
                                focusedIndex === index && styles.focus,
              ]}
            >
              <View style={[styles.mark, selected && styles.markSelected, option.disabled && styles.dim]}>
                {selected ? <View style={styles.markDot} /> : null}
              </View>
              <View style={styles.text}>
                <AppText variant="bodyStrong" colour="navy" style={option.disabled ? styles.dim : undefined}>
                  {option.title}
                </AppText>
                {option.note ? (
                  <AppText variant="small" colour="inkMuted">
                    {option.note}
                  </AppText>
                ) : null}
                {option.disabled && option.disabledNote ? (
                  <AppText variant="small" colour="inkMuted">
                    {option.disabledNote}
                  </AppText>
                ) : null}
              </View>
            </Pressable>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s8 },
  groupGap: { marginTop: space.s12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s12,
    minHeight: size.touch + space.s8,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    backgroundColor: colour.white,
    borderRadius: radius.input,
    borderWidth: 1.5,
    borderColor: colour.outline,
  },
  rowSelected: { borderColor: colour.cobalt, borderWidth: 2 },
  dim: { opacity: 0.5 },
  focus: {
    outlineStyle: "solid",
    outlineWidth: size.focusRing,
    outlineOffset: size.focusOffset,
    outlineColor: colour.cobalt,
  },
  mark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colour.outline,
    alignItems: "center",
    justifyContent: "center",
  },
  markSelected: { borderColor: colour.cobalt },
  markDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colour.cobalt },
  text: { flex: 1, gap: 2 },
});
