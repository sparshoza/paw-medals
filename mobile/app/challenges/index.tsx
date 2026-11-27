import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { components } from "../../src/api/schema";
import { problemMessage } from "../../src/api/messages";
import { asProblem, unwrap } from "../../src/api/problem";
import { qk, useChallenges, useDogs, useEnrollments } from "../../src/api/queries";
import { StampRoute } from "../../src/art/StampRoute";
import { useActiveDog } from "../../src/features/useActiveDog";
import { useApi } from "../../src/session/session";
import { AppText } from "../../src/ui/AppText";
import { Button } from "../../src/ui/Button";
import { ColourCard } from "../../src/ui/ColourCard";
import { SurfaceProvider } from "../../src/ui/context";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../src/ui/PlaceholderBlock";
import { QueryState } from "../../src/ui/QueryState";
import { Screen } from "../../src/ui/Screen";
import { colour, radius, space } from "../../src/ui/tokens";

type Challenge = components["schemas"]["ChallengeOut"];
type DogOut = components["schemas"]["DogOut"];
type Enrollment = components["schemas"]["EnrollmentSummary"];

const METRES_PER_STAMP = 16093.44; // one stamp per 10 miles
const BOX = "Medal, collar charm, framed finish photo";

function openCard(id: string) {
  router.push({ pathname: "/enrollments/[enrollmentId]", params: { enrollmentId: id } });
}

function ChallengeCard({
  challenge,
  dog,
  existing,
  busy,
  onJoin,
}: {
  challenge: Challenge;
  dog: DogOut;
  existing: Enrollment | undefined;
  busy: boolean;
  onJoin(): void;
}) {
  const stamps = Math.round(challenge.goal_m / METRES_PER_STAMP);
  const hundred = challenge.goal_m > 100000;
  return (
    <ColourCard variant={hundred ? "marigold" : "cobalt"}>
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">
          {challenge.title}
        </AppText>
        {/* The route is drawn in navy, so on cobalt it sits on a flat light panel. */}
        {hundred ? (
          <StampRoute earned={0} total={stamps} finished={false} size="card" />
        ) : (
          <SurfaceProvider surface="light">
            <View style={styles.panel}>
              <StampRoute earned={0} total={stamps} finished={false} size="card" />
            </View>
          </SurfaceProvider>
        )}
        <AppText variant="body">{BOX}</AppText>
        {existing ? (
          <>
            <AppText variant="bodyStrong">{`${dog.name} is in this one`}</AppText>
            <Button kind="onCard" label="Open the stamp card" onPress={() => openCard(existing.id)} />
          </>
        ) : (
          <Button
            kind="onCard"
            label={`Join with ${dog.name}`}
            pendingLabel="Joining"
            pending={busy}
            onPress={onJoin}
          />
        )}
      </View>
    </ColourCard>
  );
}

function List({ dog }: { dog: DogOut }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const challenges = useChallenges();
  const enrollments = useEnrollments();
  const inFlight = useRef(new Set<string>());
  const [joining, setJoining] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const find = (list: Enrollment[] | undefined, slug: string) =>
    list?.find((e) => e.dog_id === dog.id && e.challenge_slug === slug);

  async function join(slug: string) {
    if (inFlight.current.has(slug)) return;
    inFlight.current.add(slug);
    setError(null);
    setJoining(slug);
    try {
      const made = unwrap(
        await api.POST("/api/v1/challenges/{slug}/enroll", {
          params: { path: { slug } },
          body: { dog_id: dog.id },
        }),
      );
      await queryClient.invalidateQueries({ queryKey: qk.enrollments() });
      openCard(made.id);
    } catch (e) {
      const problem = asProblem(e);
      if (problem.type === "already-enrolled") {
        // Already joined: that is success, so open the card the list knows about.
        const fresh = await queryClient
          .fetchQuery({
            queryKey: qk.enrollments(),
            staleTime: 0,
            queryFn: async () => unwrap(await api.GET("/api/v1/enrollments")),
          })
          .catch(() => undefined);
        const match = find(fresh, slug);
        if (match) {
          openCard(match.id);
          return;
        }
      }
      setError(problemMessage(problem));
    } finally {
      inFlight.current.delete(slug);
      setJoining(null);
    }
  }

  return (
    <QueryState query={challenges} ground="light" placeholder={<PlaceholderBlock height={300} />}>
      <QueryState query={enrollments} ground="light" placeholder={<PlaceholderBlock height={300} />}>
        {error ? <InlineNotice kind="error">{error}</InlineNotice> : null}
        {(challenges.data ?? []).map((c) => (
          <ChallengeCard
            key={c.slug}
            challenge={c}
            dog={dog}
            existing={find(enrollments.data, c.slug)}
            busy={joining === c.slug}
            onJoin={() => void join(c.slug)}
          />
        ))}
      </QueryState>
    </QueryState>
  );
}

export default function Challenges() {
  const dogs = useDogs();
  const dog = useActiveDog(dogs.data);
  return (
    <Screen ground="light" title="Pick a challenge">
      <QueryState query={dogs} ground="light" placeholder={<PlaceholderBlock height={300} />}>
        {dog ? (
          <List dog={dog} />
        ) : (
          <ColourCard variant="cobalt">
            <View style={styles.stack}>
              <AppText variant="h3" role="heading">
                Who is walking with you?
              </AppText>
              <AppText variant="body">Add your dog to join a challenge.</AppText>
              <Button kind="onCard" label="Add your dog" onPress={() => router.push("/dogs/new")} />
            </View>
          </ColourCard>
        )}
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s12 },
  panel: { backgroundColor: colour.light, borderRadius: radius.buttonOnCard, padding: space.s8 },
});
