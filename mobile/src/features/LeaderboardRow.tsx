import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import type { components } from "../api/schema";
import { badgeSentence, badgeShort } from "../domain/copy";
import type { Board } from "../domain/race";
import { durationText, ordinal, spokenDuration } from "../domain/units";
import { AppText } from "../ui/AppText";
import { Medal, Paw, Rosette } from "../ui/icons";
import { useEntrance } from "../ui/motion";
import { colour, radius, size, space } from "../ui/tokens";

type Entry = components["schemas"]["LeaderboardEntry"];

const MAX_BADGES = 2;
const MAX_STAGGERED_ROWS = 8;
const ROW_STAGGER_MS = 30;

/**
 * The whole row as one spoken sentence. The breed is already in the sentence, so the
 * best in breed badge reads without repeating it.
 */
export function rowLabel(entry: Entry, _board: Board): string {
  const parts = [
    `${ordinal(entry.rank)}.`,
    `${entry.dog_name}, ${entry.breed}.`,
    `${spokenDuration(entry.elapsed_s)}.`,
  ];
  if (entry.mine) parts.push("Your dog.");
  for (const badge of entry.badges) {
    parts.push(`${badge === "best-in-breed" ? "Best in breed" : badgeSentence(badge, entry.breed)}.`);
  }
  return parts.join(" ");
}

function Badge({ badge, board }: { badge: string; board: Board }) {
  const Icon = badge === "best-in-breed" ? Rosette : Medal;
  return (
    <View style={styles.badge}>
      <Icon size={16} colour={colour.navy} />
      <AppText variant="small" colour="navy">
        {badgeShort(badge, board)}
      </AppText>
    </View>
  );
}

/**
 * A 64 px leaderboard row. The visitor's own rows are yellow with navy text and a "Yours"
 * tag with a paw, so ownership never rests on colour. Rows fade in on first load, at most
 * 30 ms apart and only for the first eight.
 */
export function LeaderboardRow({
  entry,
  board,
  index = 0,
}: {
  entry: Entry;
  board: Board;
  index?: number;
}) {
  const fade = useEntrance("fade", Math.min(index, MAX_STAGGERED_ROWS - 1) * ROW_STAGGER_MS);
  const shown = entry.badges.slice(0, MAX_BADGES);
  const extra = entry.badges.length - shown.length;
  const secondary = entry.mine ? "navy" : "inkMuted";
  return (
    <Animated.View style={fade}>
      <View
        accessible
        role="listitem"
        accessibilityLabel={rowLabel(entry, board)}
        style={[styles.row, entry.mine && styles.mine]}
      >
        <View style={styles.rank}>
          <AppText variant="h3" colour="navy" style={styles.rankText}>
            {String(entry.rank)}
          </AppText>
        </View>
        <View style={styles.who}>
          <View style={styles.nameLine}>
            <AppText variant="h3" colour="navy">
              {entry.dog_name}
            </AppText>
            {entry.mine ? (
              <View style={styles.tag}>
                <Paw size={16} colour={colour.navy} />
                <AppText variant="label" colour="navy">
                  Yours
                </AppText>
              </View>
            ) : null}
          </View>
          <AppText variant="small" colour={secondary} numberOfLines={2}>
            {entry.breed}
          </AppText>
          {shown.length > 0 ? (
            <View style={styles.badges}>
              {shown.map((b) => (
                <Badge key={b} badge={b} board={board} />
              ))}
              {extra > 0 ? (
                <AppText variant="small" colour="navy">{`+${extra}`}</AppText>
              ) : null}
            </View>
          ) : null}
        </View>
        <AppText variant="tabular" colour="navy" style={styles.time}>
          {durationText(entry.elapsed_s)}
        </AppText>
      </View>
      <View style={styles.dividerClip} accessible={false}>
        <View style={styles.divider} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s8,
    paddingVertical: space.s8,
    paddingHorizontal: space.s8,
    borderRadius: radius.buttonOnCard,
  },
  mine: { backgroundColor: colour.yellow },
  rank: { width: 40 },
  rankText: { fontVariant: ["tabular-nums"] },
  who: { flex: 1, gap: 2 },
  nameLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s8 },
  tag: { flexDirection: "row", alignItems: "center", gap: space.s4 },
  badges: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s12, rowGap: 2 },
  badge: { flexDirection: "row", alignItems: "center", gap: space.s4 },
  time: { textAlign: "right" },
  dividerClip: { height: 1, overflow: "hidden" },
  divider: { height: 2, borderWidth: 1, borderStyle: "dashed", borderColor: colour.outline },
});
