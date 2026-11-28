import { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";
import { router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { problemMessage } from "../../../src/api/messages";
import { asProblem, unwrap } from "../../../src/api/problem";
import { qk, runsQuery, useRun } from "../../../src/api/queries";
import type { components } from "../../../src/api/schema";
import { config } from "../../../src/config";
import type { Division } from "../../../src/domain/dogs";
import { SelfieStep } from "../../../src/features/SelfieStep";
import { isWeb } from "../../../src/platform";
import { loadRun, saveRun, type RunState } from "../../../src/run/runStore";
import { sendStoredPoints } from "../../../src/run/sendStored";
import { useApi } from "../../../src/session/session";
import { Button } from "../../../src/ui/Button";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { Screen } from "../../../src/ui/Screen";

type RunSummary = components["schemas"]["RunSummary"];

const UNREACHABLE = "Could not reach the server. Check the connection and try again.";
const unsent = (n: number) =>
  `Could not send the last ${n} GPS ${n === 1 ? "point" : "points"}. Check the connection and try again.`;

/**
 * Only the field this screen owns; everything else the run engine stored is kept as it was.
 * `serverRun` is read only when nothing is stored, and gives the run's own start time.
 */
async function markStartDone(runId: string, serverRun: () => Promise<RunSummary | undefined>): Promise<void> {
  try {
    const state = await loadRun(runId);
    if (state?.startSelfieDone) return;
    let base: RunState | null = state;
    if (!base) {
      // With nothing stored, a minimal record still stops resume from asking for the photo again.
      // Its start time must be the server's: the GPS engine drops fixes from before it.
      const run = await serverRun();
      if (!run) return;
      base = {
        raceSlug: run.race_slug,
        dogId: run.dog_id,
        startedAt: run.started_at,
        mode: isWeb() ? "replay" : "gps",
        trackId: null,
        sentCount: 0,
        points: [],
        queued: [],
        acceptedTotal: 0,
        startSelfieDone: false,
      };
    }
    await saveRun(runId, { ...base, startSelfieDone: true });
  } catch {
    // The run is open on the server either way; a missed save only shows this step once more.
  }
}

export default function RunSelfie() {
  const { runId, kind: rawKind } = useLocalSearchParams<{ runId: string; kind?: string }>();
  const kind = rawKind === "finish" ? "finish" : "start";
  const api = useApi();
  const client = useQueryClient();
  // The demo attaches a picture of a dog of the run's own division.
  const division = useRun(runId).data?.division as Division | undefined;
  const finishing = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);

  const result = `/runs/${runId}/result` as Href;

  // The photo step is a one-way door: no swipe back, no hardware back. "Pause and leave" is the exit.
  useEffect(() => {
    if (isWeb()) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, []);

  async function finish() {
    if (finishing.current) return;
    finishing.current = true;
    setError(null);
    setRetry(null);
    const again = () => () => void finish();
    // Points still queued from the live screen go first: the server judges the run on what it has.
    const sent = await sendStoredPoints(api, runId, config.demoMode);
    if (!sent.ok && sent.outcome !== "full" && sent.outcome !== "outOfWindow") {
      if (sent.outcome === "closed" || sent.problem.type === "no-active-session") {
        router.replace(result);
        return;
      }
      finishing.current = false;
      // An ended session sends the visitor to the landing page on its own.
      if (sent.outcome === "ended") return;
      setError(sent.outcome === "retry" ? unsent(sent.left) : problemMessage(sent.problem));
      setRetry(again);
      return;
    }
    try {
      unwrap(await api.POST("/api/v1/runs/{run_id}/finish", { params: { path: { run_id: runId } } }));
      // The result reads the standing and podium from the boards, which now hold this run.
      await Promise.all([
        client.invalidateQueries({ queryKey: qk.runs() }),
        client.invalidateQueries({ queryKey: qk.leaderboards() }),
      ]);
      router.replace(result);
    } catch (e) {
      const problem = asProblem(e);
      if (problem.type === "no-active-session" || problem.type === "run-closed") {
        router.replace(result);
        return;
      }
      finishing.current = false;
      setError(problem.type === "network" ? UNREACHABLE : problemMessage(problem));
      setRetry(again);
    }
  }

  async function attached() {
    if (kind === "start") {
      await markStartDone(runId, async () =>
        (await client.fetchQuery({ ...runsQuery(api), retry: false })).find((r) => r.id === runId),
      );
      router.replace(`/runs/${runId}/live` as Href);
    } else {
      await finish();
    }
  }

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Screen
        ground="navy"
        bottom={<Button kind="text" label="Pause and leave" onPress={() => router.replace("/race")} />}
      >
        <SelfieStep
          kind={kind}
          target={{ runId }}
          division={division}
          onAttached={() => void attached()}
          onClosed={() => router.replace(result)}
        />
        {error ? (
          <InlineNotice kind="error" {...(retry ? { action: { label: "Try again", onPress: retry } } : {})}>
            {error}
          </InlineNotice>
        ) : null}
      </Screen>
    </>
  );
}
