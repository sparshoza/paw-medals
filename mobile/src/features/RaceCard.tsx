import { StyleSheet, View } from "react-native";
import type { components } from "../api/schema";
import { MedalStamp } from "../art/MedalStamp";
import { distanceLabel, raceAction, raceEndedLabel, raceWeekLabel } from "../domain/race";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { ColourCard } from "../ui/ColourCard";
import { StatusChip } from "../ui/StatusChip";
import { space } from "../ui/tokens";

type RaceOut = components["schemas"]["RaceOut"];

type Props = {
  race: RaceOut;
  dog: components["schemas"]["DogOut"];
  run?: components["schemas"]["RunSummary"];
  onAction(): void;
  /** Race tab: add the distance and the medal, and read the enter action with the dog's name. */
  detailed?: boolean;
};

/** Distance, medal name and the medal drawing, for the Race tab and the race detail header. */
function MedalFacts({ race }: { race: RaceOut }) {
  return (
    <View style={styles.facts}>
      <MedalStamp size={44} />
      <View style={styles.factText}>
        <AppText variant="bodyStrong">{distanceLabel(race.distance_m)}</AppText>
        <AppText variant="body">{race.medal_name}</AppText>
      </View>
    </View>
  );
}

/** The coral header of the race detail: title, window, distance and medal. */
export function RaceHeader({ race, ended }: { race: RaceOut; ended: boolean }) {
  return (
    <ColourCard variant="coral">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">
          {race.title}
        </AppText>
        <AppText variant="body">
          {ended ? raceEndedLabel(race.window_end) : raceWeekLabel(race.window_end)}
        </AppText>
        <MedalFacts race={race} />
      </View>
    </ColourCard>
  );
}

/**
 * The coral race card. A flagged run shows as held here; the result screen has the precise
 * state. Text is white and the button is white with coral text.
 */
export function RaceCard({ race, dog, run, onAction, detailed = false }: Props) {
  const action = raceAction(run);
  const division = `${dog.division.charAt(0).toUpperCase()}${dog.division.slice(1)} division`;
  return (
    <ColourCard variant="coral">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">
          {race.title}
        </AppText>
        <AppText variant="body">{raceWeekLabel(race.window_end)}</AppText>
        <AppText variant="body">{dog.senior ? `${division}, and the senior board` : division}</AppText>
        {detailed ? <MedalFacts race={race} /> : null}
        {action.held ? <StatusChip status="held" /> : null}
        <Button
          kind="onCard"
          label={detailed && action.label === "Enter" ? `Enter with ${dog.name}` : action.label}
          onPress={onAction}
        />
      </View>
    </ColourCard>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s12 },
  // Wraps rather than breaking words: on a narrow or zoomed screen the text drops under the medal.
  facts: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.s12 },
  factText: { flexGrow: 1, flexShrink: 1, flexBasis: 120 },
});
