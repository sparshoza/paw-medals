import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { problemMessage } from "../../../src/api/messages";
import { asProblem, unwrap } from "../../../src/api/problem";
import { qk, useDogs, useEnrollments } from "../../../src/api/queries";
import { metresToMilesText } from "../../../src/domain/units";
import { SelfieStep } from "../../../src/features/SelfieStep";
import { useApi } from "../../../src/session/session";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { Check } from "../../../src/ui/icons";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../../src/ui/routeTitles";
import { Screen } from "../../../src/ui/Screen";
import { colour, space } from "../../../src/ui/tokens";

const UNREACHABLE = "Could not reach the server. Check the connection and try again.";

function Body({ id }: { id: string }) {
  const api = useApi();
  const client = useQueryClient();
  const list = useEnrollments();
  const dogs = useDogs();
  const busy = useRef(false);
  const [selfieId, setSelfieId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enrollment = list.data?.find((e) => e.id === id);
  const dogName = dogs.data?.find((d) => d.id === enrollment?.dog_id)?.name ?? "Your dog";
  const reward = { pathname: "/enrollments/[enrollmentId]/reward", params: { enrollmentId: id } } as const;
  const stamps = { pathname: "/enrollments/[enrollmentId]", params: { enrollmentId: id } } as const;

  // Already finished (a second visit, a stale link): the box is the place to be.
  if (enrollment?.finished_at) return <Redirect href={reward} />;

  async function finish() {
    if (busy.current || !selfieId) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      unwrap(
        await api.POST("/api/v1/enrollments/{enrollment_id}/finish", {
          params: { path: { enrollment_id: id } },
          body: { selfie_id: selfieId },
        }),
      );
      await client.invalidateQueries({ queryKey: qk.enrollments() });
      router.replace(reward);
    } catch (e) {
      const problem = asProblem(e);
      if (problem.type === "already-finished") {
        await client.invalidateQueries({ queryKey: qk.enrollments() });
        router.replace(reward);
        return;
      }
      if (problem.type === "not-finished") {
        router.replace(stamps);
        return;
      }
      if (problem.type === "bad-selfie") setSelfieId(null);
      setError(problem.type === "network" ? UNREACHABLE : problemMessage(problem));
      setPending(false);
      busy.current = false;
    }
  }

  return (
    <Screen
      ground="navy"
      title={ROUTE_TITLES["/enrollments/[enrollmentId]/finish"]}
      bottom={
        selfieId ? (
          <Button
            kind="primary"
            label="Finish the challenge"
            pendingLabel="Finishing"
            pending={pending}
            onPress={() => void finish()}
          />
        ) : undefined
      }
    >
      <QueryState query={list} ground="navy" placeholder={<PlaceholderBlock height={240} />}>
        {enrollment ? (
          <View style={styles.stack}>
            <AppText variant="h3" role="heading" level={2}>
              {`${dogName} walked ${Number(metresToMilesText(enrollment.goal_m))} miles`}
            </AppText>
            {selfieId ? (
              <View style={styles.attached} accessibilityLiveRegion="polite">
                <View style={styles.checkDisc}>
                  <Check size={28} colour={colour.navy} />
                </View>
                <AppText variant="bodyStrong">Finish photo attached</AppText>
              </View>
            ) : (
              <SelfieStep
                kind="finish"
                target={{ enrollmentId: id }}
                onAttached={(sid) => {
                  setError(null);
                  setSelfieId(sid);
                }}
                onClosed={() => router.replace(reward)}
              />
            )}
            {error ? <InlineNotice kind="error">{error}</InlineNotice> : null}
          </View>
        ) : (
          <InlineNotice kind="error">
            {problemMessage({ type: "not-found", title: "", status: 404, detail: "" })}
          </InlineNotice>
        )}
      </QueryState>
    </Screen>
  );
}

export default function FinishChallenge() {
  const { enrollmentId } = useLocalSearchParams<{ enrollmentId: string }>();
  return <Body id={String(enrollmentId)} />;
}

const styles = StyleSheet.create({
  stack: { gap: space.s18 },
  attached: { alignItems: "center", gap: space.s12, paddingVertical: space.s24 },
  checkDisc: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colour.white,
    alignItems: "center",
    justifyContent: "center",
  },
});
