import { StyleSheet, View } from "react-native";
import type { StandingItem } from "../domain/copy";
import { AppText } from "../ui/AppText";
import { ColourCard } from "../ui/ColourCard";
import { Medal, Pause, Rosette } from "../ui/icons";
import { colour, space } from "../ui/tokens";

type Props = { dogName: string; lines: StandingItem[]; held?: boolean };

const ICON = 20;

/**
 * "Where Biscuit stands": one line per board the dog is on, then badges, or the held line.
 * Standing lines are plain text; a medal marks a podium place and a rosette best in breed.
 */
export function StandingCard({ dogName, lines, held = false }: Props) {
  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">{`Where ${dogName} stands`}</AppText>
        {held ? (
          <View style={styles.line}>
            <Pause size={ICON} colour={colour.navy} />
            <View style={styles.text}>
              <AppText variant="body">{`${dogName}'s run is held for review, so it is not on the boards yet.`}</AppText>
            </View>
          </View>
        ) : (
          lines.map((line) => (
            <View key={line.text} style={styles.line}>
              {line.icon === "medal" ? <Medal size={ICON} colour={colour.navy} /> : null}
              {line.icon === "rosette" ? <Rosette size={ICON} colour={colour.navy} /> : null}
              <View style={styles.text}>
                <AppText variant="bodyStrong">{line.text}</AppText>
              </View>
            </View>
          ))
        )}
      </View>
    </ColourCard>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s8 },
  line: { flexDirection: "row", alignItems: "flex-start", gap: space.s8 },
  text: { flex: 1 },
});
