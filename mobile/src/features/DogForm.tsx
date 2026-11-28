import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { problemMessage } from "../api/messages";
import { asProblem, unwrap } from "../api/problem";
import { qk } from "../api/queries";
import type { components } from "../api/schema";
import { divisionFor, isSenior } from "../domain/dogs";
import { useApi } from "../session/session";
import { AppText } from "../ui/AppText";
import { BreedPicker } from "../ui/BreedPicker";
import { Button } from "../ui/Button";
import { DateField, NumberField, TextField, type FocusHandle, type InputHandle } from "../ui/fields";
import { InlineNotice } from "../ui/InlineNotice";
import { space } from "../ui/tokens";

type DogOut = components["schemas"]["DogOut"];

type FieldName = "name" | "breed" | "weight_lb" | "birthdate";
type FieldErrors = Partial<Record<FieldName, string>> & { form?: string };

const FIELDS: readonly string[] = ["name", "breed", "weight_lb", "birthdate"];
const MIN_BIRTHDATE = "1996-01-01";
const MAX_WEIGHT = 250;
const MAX_NAME = 80;

/** Splits the server's `"field: msg; field: msg"` detail onto the fields it names. */
export function mapValidationDetail(detail: string): FieldErrors {
  const out: FieldErrors = {};
  const loose: string[] = [];
  for (const part of detail.split(";")) {
    const text = part.trim();
    if (!text) continue;
    const colon = text.indexOf(":");
    const field = colon > 0 ? (text.slice(0, colon).trim().split(".").pop() ?? "") : "";
    // "field: message", or a message that starts with the field name ("birthdate cannot be in the future").
    const lead = /^(name|breed|weight_lb|birthdate)\s/.exec(text)?.[1];
    let key: FieldName | null = null;
    let message = text;
    if (colon > 0 && FIELDS.includes(field)) {
      key = field as FieldName;
      message = text.slice(colon + 1).trim();
    } else if (lead) {
      key = lead as FieldName;
    }
    if (key) out[key] = out[key] ? `${out[key]}. ${message}` : message;
    else loose.push(text);
  }
  if (loose.length > 0) out.form = loose.join("; ");
  return out;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseWeight(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function validWeight(n: number | null): n is number {
  return n !== null && n > 0 && n <= MAX_WEIGHT;
}

function validDate(text: string, today: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && text >= MIN_BIRTHDATE && text <= today;
}

type Props = { initial?: DogOut; onSaved(dog: DogOut): void };

export function DogForm({ initial, onSaved }: Props) {
  const api = useApi();
  const client = useQueryClient();
  const editing = initial !== undefined;
  const today = todayUtc();

  const [name, setName] = useState(initial?.name ?? "");
  const [breed, setBreed] = useState<string | null>(initial?.breed ?? null);
  const [weight, setWeight] = useState(initial ? String(initial.weight_lb) : "");
  const [birthdate, setBirthdate] = useState(initial?.birthdate ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const nameRef = useRef<InputHandle>(null);
  const weightRef = useRef<InputHandle>(null);
  const breedRef = useRef<FocusHandle>(null);
  const birthdateRef = useRef<FocusHandle>(null);

  const mutation = useMutation({
    mutationFn: async (body: components["schemas"]["DogCreate"]) => {
      if (initial) {
        return unwrap(
          await api.PATCH("/api/v1/dogs/{dog_id}", {
            params: { path: { dog_id: initial.id } },
            body,
          }),
        );
      }
      return unwrap(await api.POST("/api/v1/dogs", { body }));
    },
    onSuccess: async (dog) => {
      await client.invalidateQueries({ queryKey: qk.dogs() });
      onSaved(dog);
    },
    onError: (e) => {
      const problem = asProblem(e);
      if (problem.type === "validation-error") {
        const mapped = mapValidationDetail(problem.detail);
        setErrors(mapped);
        focusFirst(mapped);
        return;
      }
      setErrors({ form: problemMessage(problem) });
    },
  });

  /** Focus the first field with an error, in reading order. */
  function focusFirst(e: FieldErrors) {
    if (e.name) nameRef.current?.focus();
    else if (e.breed) breedRef.current?.focus();
    else if (e.birthdate) birthdateRef.current?.focus();
    else if (e.weight_lb) weightRef.current?.focus();
  }

  function submit() {
    const next: FieldErrors = {};
    const weightValue = parseWeight(weight);
    if (name.trim() === "") next.name = "Give your dog a name.";
    if (breed === null) next.breed = "Pick a breed. Mixed breed is at the top of the list.";
    if (!validWeight(weightValue)) {
      next.weight_lb = `Weight must be more than 0 and at most ${MAX_WEIGHT} pounds.`;
    }
    if (!validDate(birthdate, today)) {
      next.birthdate = `Pick a date from ${MIN_BIRTHDATE} up to today.`;
    }
    setErrors(next);
    if (next.name || next.breed || next.weight_lb || next.birthdate) {
      focusFirst(next);
      return;
    }
    mutation.mutate({
      name,
      breed: breed as string,
      weight_lb: weightValue as number,
      birthdate,
    });
  }

  function clear(field: FieldName) {
    setErrors((e) => (e[field] || e.form ? { ...e, [field]: undefined, form: undefined } : e));
  }

  const weightValue = parseWeight(weight);
  const weightOk = validWeight(weightValue);
  const birthOk = validDate(birthdate, today);
  const division = weightOk ? divisionFor(weightValue) : null;
  const senior = birthOk ? isSenior(birthdate, today) : false;
  const shownName = name.trim() === "" ? "This dog" : name.trim();
  const submitLabel = editing ? "Save changes" : name.trim() === "" ? "Add a dog" : `Add ${name.trim()}`;

  return (
    <View style={styles.form}>
      <TextField
        label="Name"
        value={name}
        onChange={(v) => {
          setName(v);
          clear("name");
        }}
        error={errors.name}
        inputRef={nameRef}
        maxLength={MAX_NAME}
      />
      <BreedPicker
        value={breed}
        onChange={(b) => {
          setBreed(b);
          clear("breed");
        }}
        focusRef={breedRef}
        {...(errors.breed ? { error: errors.breed } : {})}
      />
      <View style={styles.group}>
        <NumberField
          label="Weight in pounds"
          unit="lb"
          value={weight}
          onChange={(v) => {
            setWeight(v);
            clear("weight_lb");
          }}
          error={errors.weight_lb}
          inputRef={weightRef}
        />
        {division ? (
          <View accessibilityLiveRegion="polite" style={styles.preview}>
            <View style={styles.previewRow}>
              <AppText variant="body">Division</AppText>
              <AppText variant="bodyStrong">{division}</AppText>
            </View>
            <AppText variant="small" colour="inkMuted">
              Divisions keep small dogs racing small dogs.
            </AppText>
          </View>
        ) : null}
      </View>
      <View style={styles.group}>
        <DateField
          label="Birthdate"
          value={birthdate}
          onChange={(v) => {
            setBirthdate(v);
            clear("birthdate");
          }}
          error={errors.birthdate}
          focusRef={birthdateRef}
          min={MIN_BIRTHDATE}
          max={today}
        />
        {senior ? (
          <AppText variant="body" accessibilityLabel={`${shownName} also races on the senior board.`}>
            {`${shownName} also races on the senior board.`}
          </AppText>
        ) : null}
      </View>
      {editing ? (
        <AppText variant="small" colour="inkMuted">
          A race already run keeps the division it was run in.
        </AppText>
      ) : null}
      {errors.form ? <InlineNotice kind="error">{errors.form}</InlineNotice> : null}
      <Button
        kind="primary"
        label={submitLabel}
        pendingLabel="Saving"
        pending={mutation.isPending}
        onPress={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.s24 },
  group: { gap: space.s12 },
  preview: { gap: space.s4 },
  previewRow: { flexDirection: "row", gap: space.s8, alignItems: "baseline" },
});
