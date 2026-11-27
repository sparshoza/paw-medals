import { StyleSheet, View } from "react-native";
import type { components } from "../api/schema";
import { raceAction, raceWeekLabel } from "../domain/race";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { ColourCard } from "../ui/ColourCard";
import { StatusChip } from "../ui/StatusChip";
import { space } from "../ui/tokens";

type Props = {
  race: components["schemas"]["RaceOut"];
  dog: components["schemas"]["DogOut"];
  run?: components["schemas"]["RunSummary"];
  onAction(): void;
};

/**
 * The coral race card. A flagged run shows as held here; the result screen has the precise
 * state. Text is white and the button is white with coral text.
 */
export function RaceCard({ race, dog, run, onAction }: Props) {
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
        {action.held ? <StatusChip status="held" /> : null}
        <Button kind="onCard" label={action.label} onPress={onAction} />
      </View>
    </ColourCard>
  );
}

const styles = StyleSheet.create({ stack: { gap: space.s12 } });
