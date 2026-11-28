import { useState } from "react";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import type { components } from "../api/schema";
import { StampRoute } from "../art/StampRoute";
import { metresToMilesText } from "../domain/units";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { ColourCard } from "../ui/ColourCard";
import { colour, radius, size, space } from "../ui/tokens";

type EnrollmentSummary = components["schemas"]["EnrollmentSummary"];

type Props = {
  enrollment: EnrollmentSummary;
  dogName: string;
  size: "card" | "large";
  onPress?(): void;
};

function goalText(goalM: number): string {
  // 160934 m is "100", 80467 m is "50": drop a trailing ".0".
  return String(Number(metresToMilesText(goalM)));
}

function caption(left: number, finished: boolean): string {
  if (finished || left <= 0) return "Every stamp is yours";
  return `${left} ${left === 1 ? "stamp" : "stamps"} to your medal`;
}

/**
 * The challenge a dog is walking now: the unfinished enrollment closest to its goal (Home lists
 * them in the same order). `undefined` when the dog has none running.
 */
export function activeEnrollment(list: EnrollmentSummary[] | undefined, dogId: string): EnrollmentSummary | undefined {
  const share = (e: EnrollmentSummary) => (e.goal_m > 0 ? e.progress_m / e.goal_m : 0);
  return (list ?? [])
    .filter((e) => e.dog_id === dogId && e.finished_at === null)
    .sort((a, b) => share(b) - share(a))[0];
}

/** Where a stamp card goes: the reward box once finished, the finish selfie at the goal, else the challenge. */
export function openEnrollment(e: EnrollmentSummary) {
  if (e.finished_at !== null) {
    router.push({ pathname: "/enrollments/[enrollmentId]/reward", params: { enrollmentId: e.id } });
  } else if (e.progress_m >= e.goal_m) {
    router.push({ pathname: "/enrollments/[enrollmentId]/finish", params: { enrollmentId: e.id } });
  } else {
    router.push({ pathname: "/enrollments/[enrollmentId]", params: { enrollmentId: e.id } });
  }
}

/** The marigold card: everything on it is navy. */
export function StampCard({ enrollment: e, dogName, size: cardSize, onPress }: Props) {
  const [focused, setFocused] = useState(false);
  const finished = e.finished_at !== null;
  const reached = e.progress_m >= e.goal_m;
  const action = finished ? "Open the reward box" : reached ? "Take the finish selfie" : null;
  const togo = Math.max(0, e.goal_m - e.progress_m);
  const body = (
    <>
      <AppText variant="h3" role="heading">
        {e.title}
      </AppText>
      <View style={styles.numeral}>
        <AppText variant="display">{metresToMilesText(e.progress_m)}</AppText>
        <AppText variant="bodyStrong">{`/ ${goalText(e.goal_m)} mi`}</AppText>
      </View>
      <StampRoute earned={e.stamps_earned} total={e.stamps_total} finished={finished} size={cardSize} />
      <AppText variant="caption">{caption(e.stamps_total - e.stamps_earned, finished)}</AppText>
      <AppText variant="body">
        {finished
          ? `${dogName} reached the goal`
          : reached
            ? `${dogName} did it. One photo to finish.`
            : `${dogName} has ${metresToMilesText(togo)} miles to go`}
      </AppText>
    </>
  );

  return (
    <ColourCard variant="marigold">
      {action && onPress ? (
        <View style={styles.stack}>
          {body}
          <Button kind="onCard" label={action} onPress={onPress} />
        </View>
      ) : onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${e.title}, ${metresToMilesText(e.progress_m)} of ${goalText(e.goal_m)} miles`}
          onPress={onPress}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.stack, focused && styles.focus]}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.stack}>{body}</View>
      )}
    </ColourCard>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s12 },
  numeral: { flexDirection: "row", alignItems: "baseline", gap: space.s8 },
  focus: {
    outlineStyle: "solid",
    outlineWidth: size.focusRing,
    outlineOffset: size.focusOffset,
    outlineColor: colour.navy,
    borderRadius: radius.buttonOnCard,
  },
});
