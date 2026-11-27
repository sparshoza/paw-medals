import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import breeds from "../data/breeds.json";
import { AppText } from "./AppText";
import { Check } from "./icons";
import { Sheet } from "./Sheet";
import { TextField } from "./fields";
import { colour, radius, size, space } from "./tokens";

const MIXED = "Mixed breed";
const ALL: readonly string[] = breeds as string[];

/** "Mixed breed" first when it matches, then case-insensitive substring matches in list order. */
export function filterBreeds(query: string): string[] {
  const q = query.trim().toLowerCase();
  const matches = ALL.filter((b) => b !== MIXED && b.toLowerCase().includes(q));
  return MIXED.toLowerCase().includes(q) ? [MIXED, ...matches] : matches;
}

type Props = { value: string | null; onChange(b: string): void; error?: string };

export function BreedPicker({ value, onChange, error }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const results = filterBreeds(query);

  function close() {
    setOpen(false);
    setQuery("");
  }

  return (
    <View style={styles.wrap}>
      <AppText variant="label">Breed</AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Breed"
        accessibilityValue={{ text: value ?? "Not chosen" }}
        accessibilityHint={error}
        aria-invalid={error ? true : undefined}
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
      {error ? (
        <AppText variant="small" colour="navy">
          {error}
        </AppText>
      ) : null}
      <Sheet open={open} onClose={close} title="Choose a breed">
        <View style={styles.sheetBody}>
          <TextField label="Search breeds" value={query} onChange={setQuery} />
          {results.length === 0 ? (
            <AppText variant="body">No breed matches that. Try fewer letters.</AppText>
          ) : (
            results.map((b) => (
              <Pressable
                key={b}
                accessibilityRole="button"
                accessibilityLabel={b}
                accessibilityState={{ selected: b === value }}
                onPress={() => {
                  onChange(b);
                  close();
                }}
                style={styles.row}
              >
                <AppText variant={b === value ? "bodyStrong" : "body"}>{b}</AppText>
                {b === value ? <Check size={20} colour={colour.cobalt} /> : null}
              </Pressable>
            ))
          )}
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s8 },
  button: {
    minHeight: size.input,
    borderRadius: radius.input,
    backgroundColor: colour.white,
    paddingHorizontal: space.s14,
    justifyContent: "center",
  },
  sheetBody: { gap: space.s8, paddingBottom: space.s12 },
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
