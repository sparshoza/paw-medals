import { useState, type Ref } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import breeds from "../data/breeds.json";
import { AppText } from "./AppText";
import { Check } from "./icons";
import { Sheet } from "./Sheet";
import { FieldFrame, TextField, useErrorId, type FocusHandle } from "./fields";
import { colour, radius, size, space } from "./tokens";

const MIXED = "Mixed breed";
const ALL: readonly string[] = breeds as string[];

/** "Mixed breed" first when it matches, then case-insensitive substring matches in list order. */
export function filterBreeds(query: string): string[] {
  const q = query.trim().toLowerCase();
  const matches = ALL.filter((b) => b !== MIXED && b.toLowerCase().includes(q));
  return MIXED.toLowerCase().includes(q) ? [MIXED, ...matches] : matches;
}

type Props = { value: string | null; onChange(b: string): void; error?: string; focusRef?: Ref<FocusHandle> };

export function BreedPicker({ value, onChange, error, focusRef }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const results = filterBreeds(query);

  const errorId = useErrorId();

  function close() {
    setOpen(false);
    setQuery("");
  }

  return (
    <FieldFrame label="Breed" error={error} errorId={errorId}>
      <Pressable
        ref={focusRef}
        accessibilityRole="button"
        accessibilityLabel="Breed"
        accessibilityValue={{ text: value ?? "Not chosen" }}
        accessibilityHint={error}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onPress={() => setOpen(true)}
        style={[
          styles.button,
          { borderColor: error ? colour.coral : colour.outline, borderWidth: error ? 2 : 1.5 },
        ]}
      >
        <AppText variant="body" style={value ? undefined : { color: colour.inkMuted }}>
          {value ?? "Choose a breed"}
        </AppText>
      </Pressable>
      <Sheet open={open} onClose={close} title="Choose a breed" scroll={false}>
        <View style={styles.sheetBody}>
          <TextField label="Search breeds" value={query} onChange={setQuery} autoCapitalize="none" />
          <View accessibilityLiveRegion="polite">
            <AppText variant="small" colour="inkMuted">
              {results.length === 0
                ? "No breed matches that. Try fewer letters."
                : `${results.length} ${results.length === 1 ? "breed" : "breeds"}`}
            </AppText>
          </View>
          <FlatList
            style={styles.list}
            data={results}
            keyExtractor={(b) => b}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item: b }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={b}
                accessibilityState={{ selected: b === value }}
                aria-selected={b === value}
                onPress={() => {
                  onChange(b);
                  close();
                }}
                style={styles.row}
              >
                <AppText variant={b === value ? "bodyStrong" : "body"}>{b}</AppText>
                {b === value ? <Check size={20} colour={colour.cobalt} /> : null}
              </Pressable>
            )}
          />
        </View>
      </Sheet>
    </FieldFrame>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: size.input,
    borderRadius: radius.input,
    backgroundColor: colour.white,
    paddingHorizontal: space.s14,
    justifyContent: "center",
  },
  sheetBody: { gap: space.s8, paddingBottom: space.s12 },
  list: { maxHeight: 360, flexGrow: 0 },
  row: {
    minHeight: size.touch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space.s8,
    borderBottomWidth: 1,
    borderBottomColor: colour.tintLight,
  },
});
