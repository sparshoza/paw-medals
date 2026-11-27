import { createElement, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { isWeb } from "../platform";
import { AppText } from "./AppText";
import { surfaceText, useSurface } from "./context";
import { Alert } from "./icons";
import { colour, radius, size, space } from "./tokens";

export type InputHandle = ComponentRef<typeof TextInput>;

type Common = {
  label: string;
  error?: string;
  helper?: string;
};

function Frame({ label, error, helper, children }: Common & { children: ReactNode }) {
  const { surface } = useSurface();
  return (
    <View style={styles.frame}>
      <AppText variant="label">{label}</AppText>
      {children}
      {helper && !error ? (
        <AppText variant="small" style={{ color: surfaceText(surface).muted }}>
          {helper}
        </AppText>
      ) : null}
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="polite">
          <Alert size={20} colour={colour.coral} />
          <View style={styles.errorText}>
            <AppText variant="small" colour="navy">
              {error}
            </AppText>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function inputStyle(focused: boolean, error: boolean) {
  return [
    styles.input,
    { borderColor: error ? colour.coral : focused ? colour.cobalt : colour.outline },
    (focused || error) && { borderWidth: 2 },
  ];
}

type TextProps = Common & {
  value: string;
  onChange(v: string): void;
  inputRef?: Ref<InputHandle>;
  maxLength?: number;
  keyboardType?: TextInputProps["keyboardType"];
  placeholder?: string;
};

/** A labelled text input. The label and the error or helper are read with the field. */
export function TextField({
  label,
  value,
  onChange,
  error,
  helper,
  inputRef,
  maxLength,
  keyboardType,
  placeholder,
}: TextProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Frame label={label} error={error} helper={helper}>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        accessibilityHint={error ?? helper}
        aria-invalid={error ? true : undefined}
        value={value}
        onChangeText={onChange}
        maxLength={maxLength}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={colour.inkMuted}
        autoComplete="off"
        autoCorrect={false}
        autoCapitalize="words"
        importantForAutofill="no"
        textContentType="none"
        spellCheck={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={inputStyle(focused, Boolean(error))}
      />
    </Frame>
  );
}

type NumberProps = Common & {
  value: string;
  onChange(v: string): void;
  inputRef?: Ref<InputHandle>;
  unit?: string;
};

/** Decimal keypad. The value stays a string so a half-typed "12." is not rewritten. */
export function NumberField({ label, value, onChange, error, helper, inputRef, unit }: NumberProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Frame label={label} error={error} helper={helper}>
      <View style={styles.numberRow}>
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          accessibilityHint={error ?? helper}
          aria-invalid={error ? true : undefined}
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          inputMode="decimal"
          autoComplete="off"
          autoCorrect={false}
          importantForAutofill="no"
          textContentType="none"
          spellCheck={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[...inputStyle(focused, Boolean(error)), styles.grow]}
        />
        {unit ? <AppText variant="body">{unit}</AppText> : null}
      </View>
    </Frame>
  );
}

type DateProps = Common & {
  /** YYYY-MM-DD, or an empty string. */
  value: string;
  onChange(v: string): void;
  min: string;
  max: string;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalDate(ymd: string): Date {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  const d = Number(ymd.slice(8, 10));
  return new Date(y, m - 1, d, 12);
}

/** System date picker on native, a date input with min and max on web. */
export function DateField({ label, value, onChange, error, helper, min, max }: DateProps) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  if (isWeb()) {
    return (
      <Frame label={label} error={error} helper={helper}>
        {createElement("input", {
          type: "date",
          value,
          min,
          max,
          "aria-label": label,
          "aria-invalid": error ? true : undefined,
          autoComplete: "off",
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          onFocus: () => setFocused(true),
          onBlur: () => setFocused(false),
          style: {
            minHeight: size.input,
            borderRadius: radius.input,
            borderWidth: focused || error ? 2 : 1.5,
            borderStyle: "solid",
            borderColor: error ? colour.coral : focused ? colour.cobalt : colour.outline,
            paddingLeft: space.s14,
            paddingRight: space.s14,
            fontSize: 16,
            fontFamily: "Inter_400Regular",
            color: colour.navy,
            backgroundColor: colour.white,
            boxSizing: "border-box",
          },
        })}
      </Frame>
    );
  }

  function picked(event: DateTimePickerEvent, date?: Date) {
    setOpen(false);
    if (event.type === "set" && date) onChange(toYmd(date));
  }

  return (
    <Frame label={label} error={error} helper={helper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: value || "Not chosen" }}
        accessibilityHint={error ?? helper}
        onPress={() => setOpen(true)}
        style={[...inputStyle(false, Boolean(error)), styles.dateButton]}
      >
        <AppText variant="body" style={value ? undefined : { color: colour.inkMuted }}>
          {value || "Choose a date"}
        </AppText>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={value ? toLocalDate(value) : toLocalDate(max)}
          mode="date"
          minimumDate={toLocalDate(min)}
          maximumDate={toLocalDate(max)}
          onChange={picked}
        />
      ) : null}
    </Frame>
  );
}

const styles = StyleSheet.create({
  frame: { gap: space.s8 },
  input: {
    minHeight: size.input,
    borderRadius: radius.input,
    borderWidth: 1.5,
    backgroundColor: colour.white,
    paddingHorizontal: space.s14,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    color: colour.navy,
  },
  numberRow: { flexDirection: "row", alignItems: "center", gap: space.s12 },
  grow: { flex: 1 },
  dateButton: { justifyContent: "center" },
  error: { flexDirection: "row", gap: space.s8, alignItems: "flex-start" },
  errorText: { flex: 1 },
});
