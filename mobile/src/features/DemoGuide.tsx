import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { Check } from "../ui/icons";
import { SurfaceProvider } from "../ui/context";
import { colour, radius, space } from "../ui/tokens";

type Props = {
  hasRanked: boolean;
  hasFlagged: boolean;
  hasFinished: boolean;
  personaEnrollmentId: string | null;
};

function Item({ done, text }: { done: boolean; text: string }) {
  return (
    <View
      accessible
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      aria-checked={done}
      accessibilityLabel={text}
      style={styles.row}
    >
      <View style={[styles.box, done && styles.boxDone]}>
        {done ? <Check size={18} colour={colour.white} /> : null}
      </View>
      <View style={styles.text}>
        <AppText variant="body">{text}</AppText>
      </View>
    </View>
  );
}

/** Demo mode only: three things to try, ticked from real data. */
export function DemoGuide({ hasRanked, hasFlagged, hasFinished, personaEnrollmentId }: Props) {
  return (
    <SurfaceProvider surface="white" card>
      <View style={styles.card}>
        <AppText variant="h3" role="heading">
          What you can try
        </AppText>
        <Item done={hasRanked} text="Run this week's 5K and watch the server validate the GPS track" />
        <Item
          done={hasFlagged}
          text="Send a track that skips ahead 140 m in four seconds and see it held for review"
        />
        <Item done={hasFinished} text="Finish the 100 mile challenge and open the reward box" />
        {personaEnrollmentId && !hasFinished ? (
          <Button
            kind="text"
            label="Open the 100 mile stamp card"
            onPress={() =>
              router.push({
                pathname: "/enrollments/[enrollmentId]",
                params: { enrollmentId: personaEnrollmentId },
              })
            }
          />
        ) : null}
      </View>
    </SurfaceProvider>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colour.white,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colour.outline,
    padding: space.cardPadding,
    gap: space.s12,
  },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.s12 },
  text: { flex: 1 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colour.outline,
    alignItems: "center",
    justifyContent: "center",
  },
  boxDone: { backgroundColor: colour.cobalt, borderColor: colour.cobalt },
});
