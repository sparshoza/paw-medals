import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { problemMessage } from "../../src/api/messages";
import { asProblem } from "../../src/api/problem";
import { useDogs, useEnrollments, useLeaderboards, useRuns } from "../../src/api/queries";
import type { components } from "../../src/api/schema";
import { DogIllustration } from "../../src/art/DogIllustration";
import { badgeSentence } from "../../src/domain/copy";
import { ageYears, type Division } from "../../src/domain/dogs";
import { localToday } from "../../src/domain/units";
import { useActiveDog } from "../../src/features/useActiveDog";
import { useSession } from "../../src/session/session";
import { AppText } from "../../src/ui/AppText";
import { Button } from "../../src/ui/Button";
import { ColourCard } from "../../src/ui/ColourCard";
import { focusColour, useSurface } from "../../src/ui/context";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { Badge, type BadgeKind } from "../../src/art/Badge";
import { PlaceholderBlock } from "../../src/ui/PlaceholderBlock";
import { QueryState } from "../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../src/ui/routeTitles";
import { Screen } from "../../src/ui/Screen";
import { colour, radius, size, space } from "../../src/ui/tokens";

type DogOut = components["schemas"]["DogOut"];
type Run = components["schemas"]["RunSummary"];
type Enrollment = components["schemas"]["EnrollmentSummary"];
type Entry = components["schemas"]["LeaderboardEntry"];

function ageText(dog: DogOut): string {
  const years = ageYears(dog.birthdate, localToday(new Date()));
  if (years < 1) return "Under 1 year old";
  return `${years} ${years === 1 ? "year" : "years"} old`;
}

/** A tappable line that goes to another screen. */
function RowLink({ label, onPress }: { label: string; onPress(): void }) {
  const { surface } = useSurface();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        styles.link,
        focused && {
          outlineStyle: "solid" as const,
          outlineWidth: size.focusRing,
          outlineOffset: size.focusOffset,
          outlineColor: focusColour(surface),
        },
      ]}
    >
      <AppText variant="bodyStrong" colour="cobalt" style={styles.underline}>
        {label}
      </AppText>
    </Pressable>
  );
}

type BadgeLine = { key: string; text: string; kind: BadgeKind };

/** The drawing for a badge id: best in breed, a podium place, or the plain medal. */
function badgeKind(badge: string): BadgeKind {
  if (badge === "best-in-breed") return "best-in-breed";
  const place = /-([1-3])$/.exec(badge)?.[1];
  return place ? (`podium-${place}` as BadgeKind) : "medal";
}

function badgeLines(dog: DogOut, runs: Run[], entries: Map<string, Entry[]>): BadgeLine[] {
  const found: { run: Run; badge: string }[] = [];
  for (const run of runs) {
    if (run.dog_id !== dog.id || run.status !== "ranked") continue;
    const entry = entries.get(run.race_slug)?.find((e) => e.run_id === run.id);
    for (const badge of entry?.badges ?? []) found.push({ run, badge });
  }
  const bestCount = found.filter((f) => f.badge === "best-in-breed").length;
  return found.map(({ run, badge }) => {
    const sentence = badgeSentence(badge, dog.breed);
    // The race title tells repeated badges apart; a single best-in-breed needs none.
    const plain = badge === "best-in-breed" && bestCount === 1;
    return {
      key: `${run.id}-${badge}`,
      text: plain ? sentence : `${sentence}, ${run.race_title}`,
      kind: badgeKind(badge),
    };
  });
}

function DogCard({
  dog,
  index,
  active,
  badges,
  boardsReady,
  runs,
  enrollments,
  onMakeActive,
}: {
  dog: DogOut;
  index: number;
  active: boolean;
  badges: BadgeLine[];
  boardsReady: boolean;
  runs: Run[];
  enrollments: Enrollment[];
  onMakeActive(): void;
}) {
  const finishedEnrollments = enrollments.filter((e) => e.dog_id === dog.id && e.finished_at !== null);
  const rankedRuns = runs.filter((r) => r.dog_id === dog.id && r.status === "ranked");
  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <View style={styles.head}>
          <View style={styles.art}>
            <DogIllustration
              division={dog.division as Division}
              senior={dog.senior}
              size={72}
              ground={index % 2 === 0 ? "cobalt" : "marigold"}
            />
          </View>
          <View style={styles.headText}>
            <AppText variant="h3" role="heading" level={2}>
              {dog.name}
            </AppText>
            <AppText variant="body">{dog.breed}</AppText>
            <AppText variant="small" colour="inkMuted">
              {`${dog.weight_lb} lb`}
            </AppText>
            <AppText variant="small" colour="inkMuted">
              {ageText(dog)}
            </AppText>
          </View>
        </View>
        <View style={styles.tags}>
          <View style={styles.tag}>
            <AppText variant="label" colour="navy">
              {`${dog.division.charAt(0).toUpperCase()}${dog.division.slice(1)} division`}
            </AppText>
          </View>
          {dog.senior ? (
            <View style={styles.tag}>
              <AppText variant="label" colour="navy">
                Senior
              </AppText>
            </View>
          ) : null}
          {active ? (
            <View style={styles.tag}>
              <AppText variant="label" colour="navy">
                Active dog
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.section}>
          <AppText variant="bodyStrong" role="heading" level={3}>
            Badges
          </AppText>
          {badges.length > 0 ? (
            badges.map(({ key, text, kind }) => (
              <View key={key} style={styles.badge}>
                <Badge kind={kind} size={32} />
                <View style={styles.flex}>
                  <AppText variant="body">{text}</AppText>
                </View>
              </View>
            ))
          ) : boardsReady ? (
            <AppText variant="body">No badges yet. The race week is open.</AppText>
          ) : (
            <AppText variant="body" colour="inkMuted">
              Checking the leaderboard.
            </AppText>
          )}
        </View>

        {finishedEnrollments.length + rankedRuns.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="bodyStrong" role="heading" level={3}>
              Finished
            </AppText>
            {finishedEnrollments.map((e) => (
              <RowLink
                key={e.id}
                label={e.title}
                onPress={() =>
                  router.push({ pathname: "/enrollments/[enrollmentId]/reward", params: { enrollmentId: e.id } })
                }
              />
            ))}
            {rankedRuns.map((r) => (
              <RowLink
                key={r.id}
                label={r.race_title}
                onPress={() => router.push({ pathname: "/runs/[runId]/result", params: { runId: r.id } })}
              />
            ))}
          </View>
        ) : null}

        <View style={styles.actions}>
          <Button
            kind="secondary"
            label={`Edit ${dog.name}`}
            onPress={() => router.push({ pathname: "/dogs/[dogId]/edit", params: { dogId: dog.id } })}
          />
          {active ? null : (
            <Button kind="secondary" label={`Make ${dog.name} the active dog`} onPress={onMakeActive} />
          )}
        </View>
      </View>
    </ColourCard>
  );
}

function Dogs({ dogs, runs, enrollments }: { dogs: DogOut[]; runs: Run[]; enrollments: Enrollment[] }) {
  const active = useActiveDog(dogs);
  const { setActiveDogId } = useSession();
  const slugs = [...new Set(runs.filter((r) => r.status === "ranked").map((r) => r.race_slug))];
  const boards = useLeaderboards(slugs, "overall");
  const entries = new Map<string, Entry[]>();
  slugs.forEach((slug, i) => {
    const data = boards[i]?.data;
    if (data) entries.set(slug, data.entries);
  });
  const failed = boards.find((b) => b.isError);
  const ready = boards.every((b) => !b.isPending);
  return (
    <>
      {failed ? (
        <InlineNotice
          kind="error"
          action={{ label: "Try again", onPress: () => void Promise.all(boards.map((b) => b.refetch())) }}
        >
          {problemMessage(asProblem(failed.error))}
        </InlineNotice>
      ) : null}
      {dogs.map((dog, index) => (
        <DogCard
          key={dog.id}
          dog={dog}
          index={index}
          active={dog.id === active?.id}
          badges={badgeLines(dog, runs, entries)}
          boardsReady={ready && !failed}
          runs={runs}
          enrollments={enrollments}
          onMakeActive={() => setActiveDogId(dog.id)}
        />
      ))}
    </>
  );
}

export default function DogTab() {
  const dogs = useDogs();
  const runs = useRuns();
  const enrollments = useEnrollments();
  return (
    <Screen ground="light" title={ROUTE_TITLES["/dog"]}>
      <QueryState query={dogs} ground="light" placeholder={<PlaceholderBlock height={260} />}>
        <QueryState query={runs} ground="light" placeholder={<PlaceholderBlock height={120} />}>
          <QueryState query={enrollments} ground="light" placeholder={<PlaceholderBlock height={120} />}>
            <Dogs dogs={dogs.data ?? []} runs={runs.data ?? []} enrollments={enrollments.data ?? []} />
          </QueryState>
        </QueryState>
      </QueryState>
      <View style={styles.footer}>
        <Button kind="secondary" label="Add another dog" onPress={() => router.push("/dogs/new")} />
        <View style={styles.links}>
          <Button kind="text" align="start" label="About this demo" onPress={() => router.push("/about")} />
          <Button kind="text" align="start" label="Review desk" onPress={() => router.push("/desk")} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s14 },
  head: { flexDirection: "row", gap: space.s14, alignItems: "center" },
  headText: { flex: 1, gap: 2 },
  art: { borderRadius: radius.buttonOnCard, overflow: "hidden" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: space.s8 },
  tag: {
    backgroundColor: colour.tintLight,
    borderRadius: radius.chip,
    paddingHorizontal: space.s12,
    paddingVertical: space.s4,
  },
  section: { gap: space.s8 },
  badge: { flexDirection: "row", gap: space.s8, alignItems: "flex-start" },
  flex: { flex: 1 },
  actions: { gap: space.s8 },
  // Full-width button like every other one; the links sit on the gutter, not indented.
  footer: { gap: space.s14 },
  links: { gap: space.s8 },
  link: { minHeight: 44, justifyContent: "center" },
  underline: { textDecorationLine: "underline" },
});
