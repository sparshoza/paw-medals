import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useDogs, useEnrollments } from "../../src/api/queries";
import type { components } from "../../src/api/schema";
import { RouteTrace } from "../../src/art/RouteTrace";
import { trackDistanceM, type GeoPoint } from "../../src/domain/geo";
import { durationText, localToday, metresToMilesText, spokenDuration } from "../../src/domain/units";
import { activeEnrollment, openEnrollment, StampCard } from "../../src/features/StampCard";
import { WalkResultCard } from "../../src/features/WalkResultCard";
import { useActiveDog } from "../../src/features/useActiveDog";
import { useLogWalk } from "../../src/features/useLogWalk";
import { isWeb } from "../../src/platform";
import { keepFix, type Fix } from "../../src/run/gps";
import { requestLocation, watchFixes } from "../../src/run/location";
import { TRACKS } from "../../src/run/tracks";
import { AppText } from "../../src/ui/AppText";
import { Button } from "../../src/ui/Button";
import { InlineNotice } from "../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../src/ui/PlaceholderBlock";
import { QueryState } from "../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../src/ui/routeTitles";
import { Screen } from "../../src/ui/Screen";
import { space } from "../../src/ui/tokens";

type DogOut = components["schemas"]["DogOut"];

/** A tracked walk shorter than this is not worth sending; the screen offers Discard instead. */
const MIN_WALK_M = 50;
const MAX_WALK_M = 100000;
const REPLAY_POINTS = 150;
const REPLAY_MS = 8000;
const REPLAY_TICKS = 30;

const KEEP_OPEN =
  "Keep Paw Medals open during the walk. Tracking stops while the phone sleeps or another app is in front, and that part of the walk is not counted.";
const REPLAY_LINE = "Replaying a recorded synthetic walk";
const WEB_NOTE =
  "A browser cannot track a real walk. To count one, add it by hand.";
const DENIED =
  "Location is off for Paw Medals, so the walk cannot be tracked. Turn it on in your phone settings, or add the walk by hand.";
const START_FAILED = "Tracking could not start on this phone. Add the walk by hand instead.";

type Status = "asking" | "tracking" | "replaying" | "replayed" | "denied" | "failed";

function toPoint(f: Fix): GeoPoint {
  return { t: new Date(f.t).toISOString(), lat: f.lat, lon: f.lon };
}

/** Foreground GPS on a phone, a local replay of a recorded walk on the web. */
function useWalkTrack(enabled: boolean) {
  const [status, setStatus] = useState<Status>(isWeb() ? "replaying" : "asking");
  const [points, setPoints] = useState<GeoPoint[]>([]);
  const [elapsedS, setElapsedS] = useState(0);
  const stopWatch = useRef<(() => void) | null>(null);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    startedAt.current = Date.now();

    if (isWeb()) {
      const all = TRACKS.good_5k.points.slice(0, REPLAY_POINTS);
      const t0 = Date.parse(all[0]?.t ?? "");
      const step = Math.ceil(all.length / REPLAY_TICKS);
      let shown = 0;
      const timer = setInterval(() => {
        shown = Math.min(all.length, shown + step);
        const drawn = all.slice(0, shown);
        setPoints(drawn);
        // The recorded walk's own time, as the live run shows: wall-clock seconds beside the
        // replayed distance would read as an impossible pace.
        setElapsedS((Date.parse(drawn[drawn.length - 1]?.t ?? "") - t0) / 1000 || 0);
        if (shown >= all.length) {
          clearInterval(timer);
          setStatus("replayed");
        }
      }, REPLAY_MS / REPLAY_TICKS);
      return () => {
        live = false;
        clearInterval(timer);
      };
    }

    const clock = setInterval(() => setElapsedS((Date.now() - startedAt.current) / 1000), 1000);

    let last: Fix | null = null;
    (async () => {
      try {
        if ((await requestLocation()) !== "granted") {
          if (live) setStatus("denied");
          return;
        }
        const stop = await watchFixes((fix) => {
          if (!live || !keepFix(fix, last, startedAt.current)) return;
          last = fix;
          setPoints((p) => [...p, toPoint(fix)]);
        });
        if (!live) {
          stop();
          return;
        }
        stopWatch.current = stop;
        setStatus("tracking");
      } catch {
        if (live) setStatus("failed");
      }
    })();

    return () => {
      live = false;
      clearInterval(clock);
      stopWatch.current?.();
      stopWatch.current = null;
    };
  }, [enabled]);

  function stop() {
    stopWatch.current?.();
    stopWatch.current = null;
  }

  return { status, points, elapsedS, stop };
}

/** Fixes only keep arriving while the phone is awake. */
function useKeepScreenAwake(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    activateKeepAwakeAsync("walk").catch(() => {});
    return () => {
      deactivateKeepAwake("walk").catch(() => {});
    };
  }, [enabled]);
}

function goHome() {
  router.replace("/home");
}

function handEntry() {
  router.replace("/walks/new");
}

function Walk({ dog }: { dog: DogOut }) {
  const web = isWeb();
  const { post, pending, error, logged } = useLogWalk(dog.id);
  const enrollments = useEnrollments();
  const track = useWalkTrack(logged === null);
  useKeepScreenAwake(!web && logged === null);

  const distanceM = useMemo(() => trackDistanceM(track.points), [track.points]);
  const measured = Math.min(MAX_WALK_M, Math.round(distanceM));
  const unavailable = track.status === "denied" || track.status === "failed";
  const live = track.status === "tracking" || track.status === "replaying" || track.status === "replayed";
  const canFinish = measured >= MIN_WALK_M && (web ? track.status === "replayed" : track.status === "tracking");

  if (logged) {
    // The enrollments were refreshed after the walk was saved, so the card shows the new total.
    const active = activeEnrollment(enrollments.data, dog.id);
    return (
      <>
        <WalkResultCard
          dogName={dog.name}
          sentM={logged.sentM}
          result={{ credited_m: logged.credited_m, flagged: logged.flagged }}
          newStamps={logged.newStamps}
          onDone={goHome}
        />
        {active ? <StampCard
            enrollment={active}
            dogName={dog.name}
            size="card"
            {...(active.progress_m >= active.goal_m ? { onPress: () => openEnrollment(active) } : {})}
          /> : null}
      </>
    );
  }

  function finish() {
    track.stop();
    void post(measured, localToday(new Date()), "tracked");
  }

  function discard() {
    track.stop();
    goHome();
  }

  return (
    <>
      <AppText variant="h3" role="heading" level={1}>{`Walking ${dog.name}`}</AppText>
      {web ? (
        <AppText variant="small" colour="onNavyMuted">
          {`${REPLAY_LINE}. ${WEB_NOTE}`}
        </AppText>
      ) : (
        <AppText variant="small" colour="onNavyMuted">
          {KEEP_OPEN}
        </AppText>
      )}
      {unavailable ? (
        <InlineNotice kind="error">{track.status === "denied" ? DENIED : START_FAILED}</InlineNotice>
      ) : (
        <>
          <View style={styles.clockBlock}>
            <AppText
              variant="displayXL"
              testID="walk-clock"
              accessibilityLabel={`Elapsed time ${spokenDuration(track.elapsedS)}`}
            >
              {durationText(track.elapsedS)}
            </AppText>
            <AppText variant="tabular">{`${metresToMilesText(distanceM)} miles`}</AppText>
          </View>
          <RouteTrace
            points={track.points}
            ground="navy"
            view="live"
            distanceM={distanceM}
            label={`Route so far, ${metresToMilesText(distanceM)} miles`}
            fit
          />
          {track.status === "asking" || (track.status === "tracking" && track.points.length === 0) ? (
            <AppText variant="small" colour="onNavyMuted">
              Looking for GPS.
            </AppText>
          ) : null}
        </>
      )}
      {error ? <InlineNotice kind="error">{error}</InlineNotice> : null}
      <View style={styles.actions}>
        {canFinish ? (
          <Button kind="primary" tall label="Finish the walk" pendingLabel="Saving the walk" pending={pending} onPress={finish} />
        ) : web && track.status === "replaying" ? (
          <Button
            kind="primary"
            tall
            label="Finish the walk"
            disabled
            disabledReason="Finishes when the replay ends"
            onPress={finish}
          />
        ) : live && !web ? (
          <Button kind="secondary" label="Discard" onPress={discard} />
        ) : null}
        {unavailable || web ? <Button kind="secondary" label="Add a walk by hand" onPress={handEntry} /> : null}
      </View>
    </>
  );
}

function Body() {
  const dogs = useDogs();
  useEnrollments();
  const dog = useActiveDog(dogs.data);
  if (!dog) {
    return (
      <>
        <AppText variant="h3" role="heading" level={1}>
          {ROUTE_TITLES["/walks/track"]}
        </AppText>
        <InlineNotice kind="info" action={{ label: "Add a dog", onPress: () => router.push("/dogs/new") }}>
          Add a dog first, then walk with it here.
        </InlineNotice>
      </>
    );
  }
  return <Walk dog={dog} />;
}

export default function TrackedWalk() {
  const dogs = useDogs();
  // One heading: the walk itself ("Walking Biscuit"). The generic title only stands in while loading.
  return (
    <Screen ground="navy" title={dogs.isSuccess ? undefined : ROUTE_TITLES["/walks/track"]} fill>
      <QueryState query={dogs} ground="navy" placeholder={<PlaceholderBlock height={320} />}>
        <Body />
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  clockBlock: { gap: space.s4 },
  actions: { gap: space.s8 },
});
