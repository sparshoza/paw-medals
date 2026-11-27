import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import type { components } from "../../../src/api/schema";
import { problemMessage } from "../../../src/api/messages";
import { asProblem, unwrap } from "../../../src/api/problem";
import { qk, useDogs, useEnrollment, useEnrollments } from "../../../src/api/queries";
import { announce } from "../../../src/ui/a11y";
import { isWeb } from "../../../src/platform";
import { config } from "../../../src/config";
import { metresToMilesText } from "../../../src/domain/units";
import { runShortcut } from "../../../src/domain/shortcut";
import { StampCard } from "../../../src/features/StampCard";
import { useActiveDog } from "../../../src/features/useActiveDog";
import { useApi, useSession } from "../../../src/session/session";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { ColourCard } from "../../../src/ui/ColourCard";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../../src/ui/routeTitles";
import { Screen } from "../../../src/ui/Screen";
import { space } from "../../../src/ui/tokens";

type Summary = components["schemas"]["EnrollmentSummary"];

const DAY_MS = 86400000;
/** The seeded persona enrollment is created 15 days before the demo day (see sandbox/service.py). */
const PERSONA_ENROLLED_DAYS_AGO = 15;

function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Native: say it once when the goal is reached. On web the card's own line is in a live region. */
function useAnnounceReached(text: string | null) {
  useEffect(() => {
    if (text && !isWeb()) announce(text);
  }, [text]);
}

function Shortcut({
  enrollment,
  dogName,
}: {
  enrollment: Summary;
  dogName: string;
}) {
  const api = useApi();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  async function run() {
    if (busy.current) return;
    busy.current = true;
    setResult(null);
    setPending(true);
    try {
      const now = new Date();
      const todayUtc = utcDay(now);
      const outcome = await runShortcut({
        remainingM: Math.max(0, enrollment.goal_m - enrollment.progress_m),
        todayUtc,
        enrollmentCreatedAt: `${utcDay(new Date(now.getTime() - PERSONA_ENROLLED_DAYS_AGO * DAY_MS))}T00:00:00Z`,
        isPersonaEnrollment: enrollment.id === session?.personaEnrollmentId,
        postWalk: async (distanceM, walkedOn) =>
          unwrap(
            await api.POST("/api/v1/walks", {
              body: { dog_id: enrollment.dog_id, distance_m: distanceM, walked_on: walkedOn, source: "manual" },
            }),
          ),
      });
      if (outcome.requests > 0) {
        await queryClient.invalidateQueries({ queryKey: qk.enrollments() });
      }
      if (outcome.status === "partial") {
        setResult({
          kind: "error",
          text: `Some walks were added, but not all. ${problemMessage(asProblem(outcome.error))}`,
        });
      } else if (outcome.status === "not-available") {
        setResult({
          kind: "info",
          text:
            outcome.reason === "no-room"
              ? `The last two weeks have no room left for the rest of ${dogName}'s miles, so nothing was added.`
              : "The shortcut only works on the demo dog's 100 mile challenge.",
        });
      } else {
        // The loop trusts the refetched progress, not its own sum.
        const fresh = queryClient.getQueryData<components["schemas"]["EnrollmentOut"]>(qk.enrollment(enrollment.id));
        if (fresh && fresh.progress_m < fresh.goal_m) {
          setResult({
            kind: "info",
            text: `Added walks. ${metresToMilesText(fresh.goal_m - fresh.progress_m)} miles still to go.`,
          });
        }
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <ColourCard variant="white">
      <View style={styles.stack}>
        <AppText variant="h3" role="heading">{`Short on time? Log the rest of ${dogName}'s walks.`}</AppText>
        <AppText variant="body">
          In this demo, a shortcut sends real walk entries across the last two weeks, each inside the daily cap.
        </AppText>
        {result ? <InlineNotice kind={result.kind}>{result.text}</InlineNotice> : null}
        <Button
          kind="primary"
          label="Log the rest of the walks"
          pendingLabel="Logging walks"
          pending={pending}
          onPress={() => void run()}
        />
      </View>
    </ColourCard>
  );
}

function Detail({ id, walkActions }: { id: string; walkActions: ReactNode }) {
  const list = useEnrollments();
  const detail = useEnrollment(id);
  const dogs = useDogs();
  const activeDog = useActiveDog(dogs.data);
  const { session } = useSession();

  const identity = list.data?.find((e) => e.id === id);
  const dog = dogs.data?.find((d) => d.id === identity?.dog_id) ?? activeDog;
  const dogName = dog?.name ?? "Your dog";
  const merged = identity ? { ...identity, ...(detail.data ?? {}) } : null;
  const reachedNow = merged !== null && merged.finished_at === null && merged.progress_m >= merged.goal_m;
  useAnnounceReached(reachedNow ? `${dogName} did it. One photo to finish.` : null);

  const body = (() => {
    if (!identity) {
      return <InlineNotice kind="error">{problemMessage({ type: "not-found", title: "", status: 404, detail: "" })}</InlineNotice>;
    }
    // Identity from the list, progress from the detail read.
    const e: Summary = { ...identity, ...(detail.data ?? {}) };
    const finished = e.finished_at !== null;
    const reached = e.progress_m >= e.goal_m;
    const isPersona = id === session?.personaEnrollmentId;
    return (
      <>
        {/* The card flips to "did it" with its own finish button: one sentence, one action. */}
        <View accessibilityLiveRegion="polite">
          <StampCard
            enrollment={e}
            dogName={dogName}
            size="large"
            {...(finished
              ? { onPress: () => router.push({ pathname: "/enrollments/[enrollmentId]/reward", params: { enrollmentId: id } }) }
              : reached
                ? { onPress: () => router.push({ pathname: "/enrollments/[enrollmentId]/finish", params: { enrollmentId: id } }) }
                : {})}
          />
        </View>
        <AppText variant="body">Up to 10 miles count per day</AppText>
        {walkActions}
        {!finished && !reached ? (
          config.demoMode ? (
            isPersona ? (
              <Shortcut
                enrollment={e}
                dogName={dogName}
              />
            ) : (
              <InlineNotice kind="info">
                {`A new challenge takes more days than a demo session lasts. ${dogName}'s 100 miles is the one to finish here.`}
              </InlineNotice>
            )
          ) : null
        ) : null}
      </>
    );
  })();

  return (
    <QueryState query={list} ground="light" placeholder={<PlaceholderBlock height={300} />}>
      <QueryState query={detail} ground="light" placeholder={<PlaceholderBlock height={300} />}>
        {body}
      </QueryState>
    </QueryState>
  );
}

export default function StampCardDetail() {
  const { enrollmentId } = useLocalSearchParams<{ enrollmentId: string }>();
  const dogs = useDogs();
  const dog = useActiveDog(dogs.data);
  const list = useEnrollments();
  const detail = useEnrollment(String(enrollmentId));
  const identity = list.data?.find((e) => e.id === enrollmentId);
  const progress = detail.data?.progress_m ?? identity?.progress_m ?? 0;
  // At the goal the card's own button is the next step; walking more adds nothing to this card.
  const atGoal = identity !== undefined && progress >= identity.goal_m;
  return (
    // In flow under the card, not pinned: pinned buttons covered the demo shortcut card.
    <Screen ground="light" title={ROUTE_TITLES["/enrollments/[enrollmentId]"]}>
      <Detail
        id={String(enrollmentId)}
        walkActions={
          dog && !atGoal ? (
            <View style={styles.stack}>
              <Button kind="primary" label="Start a walk" onPress={() => router.push("/walks/track")} />
              <Button kind="secondary" label="Add a walk by hand" onPress={() => router.push("/walks/new")} />
            </View>
          ) : null
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s12 },
});
