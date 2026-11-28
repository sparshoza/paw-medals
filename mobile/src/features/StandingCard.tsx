import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { StandingItem } from "../domain/copy";
import { AppText } from "../ui/AppText";
import { ColourCard } from "../ui/ColourCard";
import { Medal, Pause, Rosette } from "../ui/icons";
import { colour, space } from "../ui/tokens";

type Props = { dogName: string; lines: StandingItem[]; held?: boolean };

const ICON = 20;

/** A 24 px slot on every row, empty when the row has no icon, so all the text starts in one column. */
function IconSlot({ children }: { children: ReactNode }) {
  return (
    <View
      testID="standing-icon"
      style={styles.icon}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}

/**
 * "Where Biscuit stands": one line per board the dog is on, then badges, or the held line.
 * Standing lines are plain text; a medal marks a podium place and a rosette best in breed. Every
 * row keeps the icon slot, so a line without an icon lines up with the rest.
 */
export function StandingCard({ dogName, lines, held = false }: Props) {
  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">{`Where ${dogName} stands`}</AppText>
        {held ? (
          <View style={styles.line}>
            <IconSlot>
              <Pause size={ICON} colour={colour.navy} />
            </IconSlot>
            <View style={styles.text}>
              <AppText variant="body">{`${dogName}'s run is held for review, so it is not on the boards yet.`}</AppText>
            </View>
          </View>
        ) : (
          lines.map((line) => (
            <View key={line.text} style={styles.line}>
              <IconSlot>
                {line.icon === "medal" ? <Medal size={ICON} colour={colour.navy} /> : null}
                {line.icon === "rosette" ? <Rosette size={ICON} colour={colour.navy} /> : null}
              </IconSlot>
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
  icon: { width: space.s24, minHeight: 22, alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
});
