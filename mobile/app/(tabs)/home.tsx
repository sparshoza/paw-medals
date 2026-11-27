import { useState } from "react";
import { router } from "expo-router";
import type { components } from "../../src/api/schema";
import { useDogs, useEnrollments, useRaces, useRuns } from "../../src/api/queries";
import { greeting } from "../../src/domain/copy";
import { raceAction, runFor } from "../../src/domain/race";
import { config } from "../../src/config";
import { DemoGuide } from "../../src/features/DemoGuide";
import { DogChip } from "../../src/features/DogChip";
import { DogSwitcher } from "../../src/features/DogSwitcher";
import { RaceCard } from "../../src/features/RaceCard";
import { StampCard } from "../../src/features/StampCard";
import { useActiveDog } from "../../src/features/useActiveDog";
import { useResumeRun } from "../../src/features/useResumeRun";
import { useSession } from "../../src/session/session";
import { AppText } from "../../src/ui/AppText";
import { Button } from "../../src/ui/Button";
import { ColourCard } from "../../src/ui/ColourCard";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../src/ui/PlaceholderBlock";
import { QueryState } from "../../src/ui/QueryState";
import { Screen } from "../../src/ui/Screen";
import { space } from "../../src/ui/tokens";
import { View } from "react-native";

type DogOut = components["schemas"]["DogOut"];
type Enrollment = components["schemas"]["EnrollmentSummary"];

function fraction(e: Enrollment): number {
  return e.goal_m > 0 ? e.progress_m / e.goal_m : 0;
}

function openEnrollment(e: Enrollment) {
  if (e.finished_at !== null) {
    router.push({ pathname: "/enrollments/[enrollmentId]/reward", params: { enrollmentId: e.id } });
  } else if (e.progress_m >= e.goal_m) {
    router.push({ pathname: "/enrollments/[enrollmentId]/finish", params: { enrollmentId: e.id } });
  } else {
    router.push({ pathname: "/enrollments/[enrollmentId]", params: { enrollmentId: e.id } });
  }
}

function Stamps({ dog }: { dog: DogOut }) {
  const enrollments = useEnrollments();
  const mine = (enrollments.data ?? [])
    .filter((e) => e.dog_id === dog.id)
    .sort((a, b) => fraction(b) - fraction(a));
  return (
    <QueryState query={enrollments} ground="light" placeholder={<PlaceholderBlock height={260} />}>
      {mine.length === 0 ? (
        <ColourCard variant="cobalt">
          <View style={{ gap: space.s12 }}>
            <AppText variant="h3" role="heading">
              Pick a challenge
            </AppText>
            <AppText variant="body">
              {`Walk 50 or 100 miles with ${dog.name}, one stamp for every 10 miles, and finish with a medal.`}
            </AppText>
            <Button kind="onCard" label="See the challenges" onPress={() => router.push("/challenges")} />
          </View>
        </ColourCard>
      ) : (
        mine.map((e) => (
          <StampCard
            key={e.id}
            enrollment={e}
            dogName={dog.name}
            size="card"
            onPress={() => openEnrollment(e)}
          />
        ))
      )}
    </QueryState>
  );
}

function Race({ dog }: { dog: DogOut }) {
  // GET /races?state=open returns at most one race (the weekly seed keeps one open).
  const races = useRaces("open");
  const runs = useRuns();
  const resume = useResumeRun();
  const race = races.data?.[0];
  return (
    <QueryState query={races} ground="light" placeholder={<PlaceholderBlock height={180} />}>
      {!race ? (
        <InlineNotice kind="info">No race is open right now. Past results are in the Race tab.</InlineNotice>
      ) : (
        <QueryState query={runs} ground="light" placeholder={<PlaceholderBlock height={180} />}>
          {(() => {
            const run = runFor(runs.data ?? [], dog.id, race.slug);
            return (
              <RaceCard
                race={race}
                dog={dog}
                {...(run ? { run } : {})}
                onAction={() => {
                  const { label } = raceAction(run);
                  if (label === "See the result" && run) {
                    router.push({ pathname: "/runs/[runId]/result", params: { runId: run.id } });
                  } else if (label === "Enter") {
                    router.push({ pathname: "/races/[slug]/enter", params: { slug: race.slug } });
                  } else if (run) {
                    void resume(run);
                  }
                }}
              />
            );
          })()}
        </QueryState>
      )}
    </QueryState>
  );
}

function Guide() {
  const { session } = useSession();
  const runs = useRuns();
  const enrollments = useEnrollments();
  if (!runs.data || !enrollments.data) return null;
  return (
    <DemoGuide
      hasRanked={runs.data.some((r) => r.status === "ranked")}
      hasFlagged={runs.data.some((r) => r.status === "flagged")}
      hasFinished={enrollments.data.some((e) => e.finished_at !== null)}
      personaEnrollmentId={session?.personaEnrollmentId ?? null}
    />
  );
}

export default function Home() {
  const dogs = useDogs();
  const dog = useActiveDog(dogs.data);
  const [switching, setSwitching] = useState(false);

  return (
    <Screen
      ground="light"
      title={greeting(new Date().getHours())}
    >
      <QueryState query={dogs} ground="light" placeholder={<PlaceholderBlock height={64} />}>
        {dog ? (
          <>
            <DogChip dog={dog} onPress={() => setSwitching(true)} />
            <DogSwitcher open={switching} onClose={() => setSwitching(false)} />
            <Stamps dog={dog} />
            <Race dog={dog} />
            {/* In flow, not pinned: pinned buttons covered the race card, the way into the race. */}
            <View style={{ gap: space.s8, marginTop: space.s12 }}>
              <Button kind="primary" label="Start a walk" onPress={() => router.push("/walks/track")} />
              <Button kind="secondary" label="Add a walk by hand" onPress={() => router.push("/walks/new")} />
            </View>
            {config.demoMode ? <Guide /> : null}
          </>
        ) : (
          <ColourCard variant="cobalt">
            <View style={{ gap: space.s12 }}>
              <AppText variant="h3" role="heading">
                Who is walking with you?
              </AppText>
              <AppText variant="body">Add your dog to start collecting stamps and racing.</AppText>
              <Button kind="onCard" label="Add your dog" onPress={() => router.push("/dogs/new")} />
            </View>
          </ColourCard>
        )}
      </QueryState>
    </Screen>
  );
}
