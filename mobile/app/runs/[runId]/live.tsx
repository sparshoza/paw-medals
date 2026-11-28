import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackHandler, StyleSheet, useWindowDimensions, View } from "react-native";
import { router, Stack, useLocalSearchParams, type Href } from "expo-router";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useDogs, useRuns } from "../../../src/api/queries";
import { config } from "../../../src/config";
import { KilometreStrip } from "../../../src/art/KilometreStrip";
import { RouteTrace } from "../../../src/art/RouteTrace";
import type { GeoPoint } from "../../../src/domain/geo";
import { durationText, kmText, paceText, spokenDuration } from "../../../src/domain/units";
import { isWeb } from "../../../src/platform";
import { FINISH_GATE_M } from "../../../src/run/gps";
import { loadRun, saveRun, type RunState } from "../../../src/run/runStore";
import { useGpsRun } from "../../../src/run/useGpsRun";
import { useReplayRun } from "../../../src/run/useReplayRun";
import { useApi } from "../../../src/session/session";
import { announce } from "../../../src/ui/a11y";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../../src/ui/routeTitles";
import { Screen } from "../../../src/ui/Screen";
import { Sheet } from "../../../src/ui/Sheet";
import { space } from "../../../src/ui/tokens";

const FINISH_LABEL = "Take the finish selfie";
// Brief 4.14, cut to one sentence so the screen fits 320 by 700 without scrolling.
const REPLAY_NOTE = "Replaying a recorded synthetic walk about 80 times faster than real time.";
/** Below this window height the route drawing's floor drops by 40 px. */
const SHORT_WINDOW = 740;
const KEEP_OPEN =
  "Keep Paw Medals open during the run. If the phone sleeps for over a minute, the run is held for review.";
const GPS_LOOKING = "Looking for GPS. A gap longer than a minute holds the run for review.";
const END_EARLY_CONFIRM = "Ending before 5 km means the run is held as too short. End anyway?";
const SESSION_ENDED = "Your demo session ended. Start a fresh one.";
const LIMIT = "This demo session has used all its changes.";
const WINDOW_OVER = "The race week ended before this run finished. Finish the run with the points already saved.";
const FULL = "This run has sent all the GPS points the server accepts. Finish the run to save it.";
const GENERIC_STOP = "Something went wrong on our side.";

type StopStatus = "ended" | "limit" | "full" | "error" | "windowOver";

const pointsText = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;

/** Announces each whole kilometre once. Where a restored run starts from is not news. */
function useKilometreAnnouncer(distanceM: number): void {
  const km = Math.floor(Math.max(0, distanceM) / 1000);
  const last = useRef(km);
  useEffect(() => {
    if (km > last.current) {
      announce(`${km} ${km === 1 ? "kilometre" : "kilometres"} done`);
    }
    last.current = km;
  }, [km]);
}

function goFinishSelfie(runId: string) {
  router.replace(`/runs/${runId}/selfie?kind=finish` as Href);
}

function goResult(runId: string) {
  router.replace(`/runs/${runId}/result` as Href);
}

/** Fixes only keep arriving while the phone is awake; a replay needs it on a phone too. */
function useKeepScreenAwake(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    activateKeepAwakeAsync("run").catch(() => {});
    return () => {
      deactivateKeepAwake("run").catch(() => {});
    };
  }, [enabled]);
}

const STOP_WAIT_MS = 10000;
const FINISHING = "Finishing. Waiting for signal to send the last points.";

function pauseAndLeave() {
  router.replace("/race");
}

/** Replay and GPS share the layout; each passes its own notices and action. */
function LiveFrame(props: {
  header: string;
  elapsedS: number;
  distanceM: number;
  points: GeoPoint[];
  accepted: number;
  note: string;
  notices: ReactNode;
  action: ReactNode;
}) {
  const { header, elapsedS, distanceM, points, accepted, note, notices, action } = props;
  useKilometreAnnouncer(distanceM);
  const { height } = useWindowDimensions();
  const pace = paceText(elapsedS, distanceM);

  // A swipe or the back button would drop tracking without a word: "Pause and leave" is the exit.
  useEffect(() => {
    if (isWeb()) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, []);

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      {/* Built to fit one phone screen: the route drawing takes whatever height is left and
          shrinks to 160 px (120 px on a window under 740 px tall) before anything scrolls. */}
      <Screen
        ground="navy"
        fill
        bottom={
          <View style={styles.bottom}>
            {action}
            <Button kind="text" label="Pause and leave" onPress={pauseAndLeave} />
          </View>
        }
      >
        {/* The one heading: the dog and the race (brief 4.14), not a generic label above it. */}
        <AppText variant="h3" role="heading" level={1}>
          {header || ROUTE_TITLES["/runs/[runId]/live"]}
        </AppText>
        <View style={styles.clockBlock}>
          <AppText
            variant="displayXL"
            testID="live-clock"
            accessibilityLabel={`Elapsed time ${spokenDuration(elapsedS)}`}
          >
            {durationText(elapsedS)}
          </AppText>
          <View style={styles.paceRow}>
            <AppText variant="tabular">{`${kmText(distanceM)} km`}</AppText>
            {pace.perKm ? (
              <AppText variant="small" colour="onNavyMuted">
                {`${pace.perKm} per km, ${pace.perMi} per mile`}
              </AppText>
            ) : null}
          </View>
        </View>
        <RouteTrace
          points={points}
          ground="navy"
          view="live"
          distanceM={distanceM}
          fit
          fitMinHeight={height < SHORT_WINDOW ? 120 : 160}
        />
        <KilometreStrip metres={distanceM} ground="navy" />
        <AppText variant="small" colour="onNavyMuted">
          {`${pointsText(accepted)} accepted by the server`}
        </AppText>
        {notices}
        <AppText variant="small" colour="onNavyMuted">
          {note}
        </AppText>
      </Screen>
    </>
  );
}

/** What each stop-sending state says and which way out it offers. */
function StopNotice({ status, message }: { status: StopStatus; message: string | null }) {
  const fresh = { label: "Start a fresh demo", onPress: () => router.replace("/") };
  switch (status) {
    case "ended":
      return (
        <InlineNotice kind="error" action={fresh}>
          {message ?? SESSION_ENDED}
        </InlineNotice>
      );
    case "limit":
      return (
        <InlineNotice kind="error" action={fresh}>
          {message ?? LIMIT}
        </InlineNotice>
      );
    case "windowOver":
      return <InlineNotice kind="error">{WINDOW_OVER}</InlineNotice>;
    case "full":
      return <InlineNotice kind="info">{message ?? FULL}</InlineNotice>;
    case "error":
      return (
        <InlineNotice kind="error">
          {`${message ?? GENERIC_STOP} Pause and leave, then open the run again to retry.`}
        </InlineNotice>
      );
  }
}

function ReplayLive({ runId, state, header }: { runId: string; state: RunState; header: string }) {
  const api = useApi();
  const r = useReplayRun({ runId, state, api });
  const leaving = useRef(false);
  useKeepScreenAwake(!isWeb());

  useEffect(() => {
    if (r.status === "closed" && !leaving.current) {
      leaving.current = true;
      goResult(runId);
    }
  }, [r.status, runId]);

  function finish() {
    if (leaving.current) return;
    leaving.current = true;
    goFinishSelfie(runId);
  }

  const stopped = r.status === "ended" || r.status === "limit" || r.status === "error" || r.status === "full";
  const canFinish = r.status === "done" || r.status === "full";
  const action = canFinish ? (
    <Button kind="primary" tall label={FINISH_LABEL} onPress={finish} />
  ) : r.status === "sending" ? (
    <Button kind="text" label="Skip to the finish" onPress={r.skipToFinish} />
  ) : null;

  return (
    <LiveFrame
      header={header}
      elapsedS={r.trackElapsedS}
      distanceM={r.distanceM}
      points={r.drawn}
      accepted={r.acceptedTotal}
      note={REPLAY_NOTE}
      action={action}
      notices={
        <>
          {r.retrying ? (
            <InlineNotice kind="info">
              {`Saving ${pointsText(r.pendingCount)} on this phone until the signal is back`}
            </InlineNotice>
          ) : null}
          {stopped ? <StopNotice status={r.status as StopStatus} message={r.message} /> : null}
        </>
      }
    />
  );
}

function GpsLive({ runId, state, header }: { runId: string; state: RunState; header: string }) {
  const api = useApi();
  const g = useGpsRun({ runId, state, api, demoMode: config.demoMode });
  const leaving = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // The finish wait outlives a tap on "Pause and leave": once the screen is gone, its timer and a
  // late stop() must not send the visitor on to the finish photo.
  const mounted = useRef(true);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(stopTimer.current);
    };
  }, []);

  useKeepScreenAwake(true);

  useEffect(() => {
    if (g.status === "closed" && !leaving.current) {
      leaving.current = true;
      goResult(runId);
    }
  }, [g.status, runId]);

  async function finish() {
    if (leaving.current) return;
    leaving.current = true;
    setBusy(true);
    setConfirming(false);
    try {
      // Buffered points go first, but offline this could wait forever: after a while go on anyway.
      // The queue stays stored and the finish photo screen sends it before the run is finished.
      await Promise.race([
        g.stop(),
        new Promise<void>((resolve) => {
          stopTimer.current = setTimeout(resolve, STOP_WAIT_MS);
        }),
      ]);
    } catch {
      // Nothing to wait for; the finish photo is still the next step.
    } finally {
      clearTimeout(stopTimer.current);
      if (mounted.current) goFinishSelfie(runId);
    }
  }

  const stopped =
    g.status === "ended" ||
    g.status === "limit" ||
    g.status === "error" ||
    g.status === "full" ||
    g.status === "windowOver";
  const canFinish =
    g.status === "full" || g.status === "windowOver" || (g.status === "tracking" && g.distanceM >= FINISH_GATE_M);
  const early = g.status === "tracking" && !canFinish;
  const action = canFinish ? (
    <Button kind="primary" tall label={FINISH_LABEL} pending={busy} onPress={() => void finish()} />
  ) : early ? (
    <Button kind="secondary" label="End early" onPress={() => setConfirming(true)} />
  ) : null;

  return (
    <>
      <LiveFrame
        header={header}
        elapsedS={g.elapsedS}
        distanceM={g.distanceM}
        points={g.kept}
        accepted={g.acceptedTotal}
        note={KEEP_OPEN}
        action={action}
        notices={
          <>
            {g.signalLost && g.status === "tracking" ? <InlineNotice kind="info">{GPS_LOOKING}</InlineNotice> : null}
            {g.retrying && g.queued > 0 ? (
              <InlineNotice kind="info">
                {`Saving ${pointsText(g.queued)} on this phone until the signal is back`}
              </InlineNotice>
            ) : null}
            {busy ? <InlineNotice kind="info">{FINISHING}</InlineNotice> : null}
            {stopped ? <StopNotice status={g.status as StopStatus} message={g.message} /> : null}
          </>
        }
      />
      <Sheet open={confirming} onClose={() => setConfirming(false)} title="End the run early?">
        <View style={styles.confirm}>
          <AppText variant="body">{END_EARLY_CONFIRM}</AppText>
          <Button kind="primary" label="End anyway" onPress={() => void finish()} />
          <Button kind="secondary" label="Keep going" onPress={() => setConfirming(false)} />
        </View>
      </Sheet>
    </>
  );
}

export default function LiveRun() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const runs = useRuns();
  const dogs = useDogs();
  const [state, setState] = useState<RunState | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    loadRun(runId)
      .then((s) => {
        if (live) setState(s);
      })
      .catch(() => {
        if (live) setState(null);
      });
    return () => {
      live = false;
    };
  }, [runId]);

  const run = runs.data?.find((r) => r.id === runId);
  const dogName = dogs.data?.find((d) => d.id === (run?.dog_id ?? state?.dogId))?.name;
  const header = run && !dogs.isPending ? [dogName, run.race_title].filter(Boolean).join(", ") : "";
  const finished = run !== undefined && run.status !== "open";

  useEffect(() => {
    if (finished) goResult(runId);
  }, [finished, runId]);

  async function restart() {
    if (!run) return;
    // Safe on any run: the server merge is idempotent, so resending from point 0 changes nothing.
    const fresh: RunState = {
      raceSlug: run.race_slug,
      dogId: run.dog_id,
      startedAt: run.started_at,
      mode: "replay",
      trackId: "good_5k",
      sentCount: 0,
      points: [],
      queued: [],
      acceptedTotal: 0,
      startSelfieDone: true,
    };
    try {
      await saveRun(runId, fresh);
    } catch {
      // The replay runs from memory either way.
    }
    setState(fresh);
  }

  const title = ROUTE_TITLES["/runs/[runId]/live"];
  return (
    <QueryState query={runs} ground="navy" placeholder={<PlaceholderBlock height={320} />}>
      {state === undefined || finished ? (
        <Screen ground="navy" title={title}>
          <PlaceholderBlock height={320} />
        </Screen>
      ) : state === null ? (
        <Screen ground="navy" title={title} bottom={<Button kind="text" label="Pause and leave" onPress={pauseAndLeave} />}>
          {isWeb() && run ? (
            <>
              <AppText variant="body">This run was started in another tab.</AppText>
              <Button kind="primary" tall label="Replay the honest track" onPress={() => void restart()} />
            </>
          ) : (
            <AppText variant="body">
              {isWeb()
                ? "This run could not be found in this browser. Pause and leave, then start a new run when the race is open."
                : "This run has no saved track on this device. Pause and leave, then start a new run when the race is open."}
            </AppText>
          )}
        </Screen>
      ) : state.mode === "replay" ? (
        <ReplayLive runId={runId} state={state} header={header} />
      ) : (
        <GpsLive runId={runId} state={state} header={header} />
      )}
    </QueryState>
  );
}

const styles = StyleSheet.create({
  bottom: { gap: space.s8 },
  clockBlock: { gap: space.s4 },
  paceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.s12 },
  confirm: { gap: space.s12 },
});
