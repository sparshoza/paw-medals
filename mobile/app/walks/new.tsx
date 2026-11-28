import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useDogs, useEnrollments } from "../../src/api/queries";
import { LOOKED_AT_LINE, WalkResultCard } from "../../src/features/WalkResultCard";
import { useActiveDog } from "../../src/features/useActiveDog";
import { useLogWalk } from "../../src/features/useLogWalk";
import { localToday, milesToMetres } from "../../src/domain/units";
import { AppText } from "../../src/ui/AppText";
import { Button } from "../../src/ui/Button";
import { DateField, NumberField, type FocusHandle, type InputHandle } from "../../src/ui/fields";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../src/ui/PlaceholderBlock";
import { QueryState } from "../../src/ui/QueryState";
import { RadioList } from "../../src/ui/RadioList";
import { ROUTE_TITLES } from "../../src/ui/routeTitles";
import { Screen } from "../../src/ui/Screen";
import { space } from "../../src/ui/tokens";

const MAX_MILES = 62;
/** Above this a single walk is stored for a person to look at (still counted). */
const LOOK_OVER_M = 12875;
const BACK_DAYS = 30;

function daysAgo(now: Date, days: number): string {
  return localToday(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

function parseMiles(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

function Form() {
  const dogs = useDogs();
  useEnrollments();
  const active = useActiveDog(dogs.data);
  const [pickedDogId, setPickedDogId] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const today = localToday(now);
  const oldest = daysAgo(now, BACK_DAYS);
  const [miles, setMiles] = useState("");
  const [date, setDate] = useState(today);
  const [submitted, setSubmitted] = useState(false);
  const milesRef = useRef<InputHandle>(null);
  const dateRef = useRef<FocusHandle>(null);

  const dog = dogs.data?.find((d) => d.id === pickedDogId) ?? active;
  const { post, pending, error, logged } = useLogWalk(dog?.id);

  const value = parseMiles(miles);
  const metres = value === null ? 0 : milesToMetres(value);
  const tooLong = value !== null && value > MAX_MILES;
  let milesError: string | undefined;
  if (tooLong) milesError = `A walk can be up to ${MAX_MILES} miles.`;
  else if (submitted && metres < 1) milesError = "Enter how far the walk was, in miles.";

  let dateError: string | undefined;
  if (submitted) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) dateError = "Choose the day of the walk.";
    else if (date > today) dateError = "Pick today or an earlier day.";
    else if (date < oldest) dateError = `Pick a day in the last ${BACK_DAYS} days.`;
  }

  function submit() {
    setSubmitted(true);
    const badMiles = tooLong || metres < 1;
    const badDate = !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < oldest;
    // The first invalid field takes focus so the error next to it is read first.
    if (badMiles) milesRef.current?.focus();
    else if (badDate) dateRef.current?.focus();
    if (!dog || badMiles || badDate) return;
    void post(metres, date, "manual");
  }

  if (!dog) {
    return (
      <InlineNotice kind="info" action={{ label: "Add a dog", onPress: () => router.push("/dogs/new") }}>
        Add a dog first, then log its walks here.
      </InlineNotice>
    );
  }

  if (logged) {
    return (
      <WalkResultCard
        dogName={dog.name}
        sentM={logged.sentM}
        result={{ credited_m: logged.credited_m, flagged: logged.flagged }}
        newStamps={logged.newStamps}
        onDone={() => router.replace("/home")}
      />
    );
  }

  return (
    <View style={styles.form}>
      {dogs.data && dogs.data.length > 1 ? (
        <RadioList
          label="Dog"
          value={dog.id}
          onChange={setPickedDogId}
          options={dogs.data.map((d) => ({ value: d.id, title: d.name }))}
        />
      ) : (
        <AppText variant="bodyStrong">{`Walk for ${dog.name}`}</AppText>
      )}
      <NumberField
        label="Distance in miles"
        value={miles}
        onChange={setMiles}
        error={milesError}
        unit="miles"
        inputRef={milesRef}
      />
      {metres > LOOK_OVER_M && !tooLong ? <InlineNotice kind="info">{LOOKED_AT_LINE}</InlineNotice> : null}
      <DateField
        label="Date"
        value={date}
        onChange={setDate}
        min={oldest}
        max={today}
        error={dateError}
        focusRef={dateRef}
      />
      <AppText variant="small" colour="inkMuted">
        Up to 10 miles count per day.
      </AppText>
      {error ? <InlineNotice kind="error">{error}</InlineNotice> : null}
      <Button
        kind="primary"
        label="Log the walk"
        pendingLabel="Logging the walk"
        pending={pending}
        onPress={submit}
      />
    </View>
  );
}

export default function NewWalk() {
  const dogs = useDogs();
  return (
    <Screen ground="light" title={ROUTE_TITLES["/walks/new"]}>
      <QueryState query={dogs} ground="light" placeholder={<PlaceholderBlock height={240} />}>
        <Form />
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space.sectionGap },
});
