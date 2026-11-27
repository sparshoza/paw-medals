import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { MedalStamp } from "../art/MedalStamp";
import { walkResultText } from "../domain/copy";
import { announce } from "../ui/a11y";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { ColourCard } from "../ui/ColourCard";
import { useEntrance } from "../ui/motion";
import { StatusChip } from "../ui/StatusChip";
import { space } from "../ui/tokens";

export const LOOKED_AT_LINE = "Walks over 8 miles are looked at by a person. It still counts.";

type Props = {
  dogName: string;
  sentM: number;
  result: { credited_m: number; flagged: boolean };
  /** Stamps earned by this walk (after minus before). */
  newStamps: number;
  onDone(): void;
};

/** A new stamp lands: scale 1.15 to 1 with a fade, or a fade alone under reduced motion. */
function Landing({ children }: { children: ReactNode }) {
  const style = useEntrance("stampLand");
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** What the server did with a walk, in words. Shared by the hand form and the tracked walk. */
export function WalkResultCard({ dogName, sentM, result, newStamps, onDone }: Props) {
  const text = walkResultText(dogName, sentM, result.credited_m);
  const stampText = newStamps === 1 ? `A new stamp for ${dogName}` : `${newStamps} new stamps for ${dogName}`;

  useEffect(() => {
    announce(newStamps > 0 ? `${text} ${stampText}.` : text);
    // Said once, when the result first appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">
          {text}
        </AppText>
        {result.flagged ? (
          <>
            <StatusChip status="heldForLook" />
            <AppText variant="body">{LOOKED_AT_LINE}</AppText>
          </>
        ) : null}
        {newStamps > 0 ? (
          <Landing>
            <View style={styles.stamp}>
              <MedalStamp size={56} finished={false} />
              <AppText variant="bodyStrong">{stampText}</AppText>
            </View>
          </Landing>
        ) : null}
        <Button kind="primary" label="Done" onPress={onDone} />
      </View>
    </ColourCard>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s12 },
  stamp: { flexDirection: "row", alignItems: "center", gap: space.s12 },
});
