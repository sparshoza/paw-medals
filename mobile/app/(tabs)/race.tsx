import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import type { ComponentType } from "react";
import type { components } from "../../src/api/schema";
import { useDogs, useRaces, useRuns } from "../../src/api/queries";
import { durationText } from "../../src/domain/units";
import { raceAction, runFor } from "../../src/domain/race";
import { RaceCard } from "../../src/features/RaceCard";
import { useActiveDog } from "../../src/features/useActiveDog";
import { useResumeRun } from "../../src/features/useResumeRun";
import { AppText } from "../../src/ui/AppText";
import { Button } from "../../src/ui/Button";
import { ColourCard } from "../../src/ui/ColourCard";
import { Check, Dot, Pause, type IconProps } from "../../src/ui/icons";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../src/ui/PlaceholderBlock";
import { QueryState } from "../../src/ui/QueryState";
import { Screen } from "../../src/ui/Screen";
import { colour, radius, size, space } from "../../src/ui/tokens";

type DogOut = components["schemas"]["DogOut"];
type RaceOut = components["schemas"]["RaceOut"];
type RunSummary = components["schemas"]["RunSummary"];

function statusText(dog: DogOut, run: RunSummary): { text: string; Icon: ComponentType<IconProps> } {
  if (run.status === "ranked") {
    const time = run.elapsed_s === null ? "" : `, ${durationText(run.elapsed_s)}`;
    return { text: `${dog.name}, ranked${time}`, Icon: Check };
  }
  if (run.status === "flagged") return { text: `${dog.name}, held for review`, Icon: Pause };
  return { text: `${dog.name}, run in progress`, Icon: Dot };
}

function openResult(run: RunSummary) {
  router.push({ pathname: "/runs/[runId]/result", params: { runId: run.id } });
}

function StatusRows({ race, dogs, runs }: { race: RaceOut; dogs: DogOut[]; runs: RunSummary[] }) {
  const resume = useResumeRun();
  const rows = dogs.flatMap((dog) => {
    const run = runFor(runs, dog.id, race.slug);
    return run ? [{ dog, run }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <View style={styles.rows}>
      {rows.map(({ dog, run }) => {
        const { text, Icon } = statusText(dog, run);
        return (
          <Pressable
            key={run.id}
            accessibilityRole="button"
            accessibilityLabel={text}
            onPress={() => (run.status === "open" ? void resume(run) : openResult(run))}
            style={styles.statusRow}
          >
            <Icon size={20} colour={colour.navy} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{text}</AppText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function openRace(race: RaceOut) {
  router.push({ pathname: "/races/[slug]", params: { slug: race.slug } });
}

function OpenRace({ race, dogs }: { race: RaceOut; dogs: DogOut[] }) {
  const runs = useRuns();
  const dog = useActiveDog(dogs);
  const resume = useResumeRun();
  return (
    <QueryState query={runs} ground="light" placeholder={<PlaceholderBlock height={220} />}>
      {dog ? (
        <>
          {(() => {
            const run = runFor(runs.data ?? [], dog.id, race.slug);
            return (
              <RaceCard
                race={race}
                dog={dog}
                detailed
                {...(run ? { run } : {})}
                onAction={() => {
                  const { label } = raceAction(run);
                  if (label === "See the result" && run) openResult(run);
                  else if (label === "Enter") {
                    router.push({ pathname: "/races/[slug]/enter", params: { slug: race.slug } });
                  } else if (run) {
                    void resume(run);
                  }
                }}
              />
            );
          })()}
          <StatusRows race={race} dogs={dogs} runs={runs.data ?? []} />
        </>
      ) : (
        <ColourCard variant="cobalt">
          <View style={styles.stack}>
            <AppText variant="h3" role="heading">
              {race.title}
            </AppText>
            <AppText variant="body">Add your dog to enter the race.</AppText>
            <Button kind="onCard" label="Add your dog" onPress={() => router.push("/dogs/new")} />
          </View>
        </ColourCard>
      )}
    </QueryState>
  );
}

function PastRaces() {
  const past = useRaces("past");
  if (past.isError) {
    return (
      <InlineNotice kind="error" action={{ label: "Try again", onPress: () => void past.refetch() }}>
        Past races could not be loaded.
      </InlineNotice>
    );
  }
  if (!past.data || past.data.length === 0) return null;
  return (
    <View style={styles.stack}>
      <AppText variant="h3" role="heading">
        Past races
      </AppText>
      {past.data.map((race) => (
        <Pressable
          key={race.slug}
          accessibilityRole="button"
          accessibilityLabel={`${race.title}, See results`}
          onPress={() => openRace(race)}
          style={styles.pastRow}
        >
          <View style={styles.flex}>
            <AppText variant="bodyStrong">{race.title}</AppText>
            <AppText variant="small" colour="inkMuted">
              See results
            </AppText>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

export default function Race() {
  const open = useRaces("open");
  const dogs = useDogs();
  // GET /races?state=open returns at most one race (the weekly seed keeps one open).
  const race = open.data?.[0];
  return (
    <Screen ground="light" title="Race">
      <QueryState query={open} ground="light" placeholder={<PlaceholderBlock height={220} />}>
        {!race ? (
          <InlineNotice kind="info">No race is open right now.</InlineNotice>
        ) : (
          <QueryState query={dogs} ground="light" placeholder={<PlaceholderBlock height={220} />}>
            <OpenRace race={race} dogs={dogs.data ?? []} />
          </QueryState>
        )}
      </QueryState>
      <PastRaces />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s12 },
  flex: { flex: 1 },
  rows: { gap: space.s8 },
  statusRow: {
    minHeight: size.touch + space.s8,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s8,
    paddingHorizontal: space.s14,
    paddingVertical: space.s8,
    backgroundColor: colour.white,
    borderWidth: 1,
    borderColor: colour.outline,
    borderRadius: radius.input,
  },
  pastRow: {
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space.s14,
    paddingVertical: space.s8,
    backgroundColor: colour.white,
    borderWidth: 1,
    borderColor: colour.outline,
    borderRadius: radius.input,
  },
});
