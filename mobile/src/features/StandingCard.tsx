import { StyleSheet, View } from "react-native";
import { AppText } from "../ui/AppText";
import { ColourCard } from "../ui/ColourCard";
import { Medal, Pause } from "../ui/icons";
import { colour, space } from "../ui/tokens";

type Props = { dogName: string; lines: string[]; held?: boolean };

/** "Where Biscuit stands": one line per board the dog is on, or the held line. Text plus icon. */
export function StandingCard({ dogName, lines, held = false }: Props) {
  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">{`Where ${dogName} stands`}</AppText>
        {held ? (
          <View style={styles.line}>
            <Pause size={20} colour={colour.navy} />
            <View style={styles.text}>
              <AppText variant="body">{`${dogName}'s run is held for review, so it is not on the boards yet.`}</AppText>
            </View>
          </View>
        ) : (
          lines.map((line) => (
            <View key={line} style={styles.line}>
              <Medal size={20} colour={colour.navy} />
              <View style={styles.text}>
                <AppText variant="bodyStrong">{line}</AppText>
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
