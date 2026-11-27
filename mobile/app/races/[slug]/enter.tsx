import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Switch, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { problemMessage } from "../../../src/api/messages";
import { asProblem, unwrap, type Problem } from "../../../src/api/problem";
import { qk, useDogs, useRuns } from "../../../src/api/queries";
import type { components } from "../../../src/api/schema";
import { nextDemoDog } from "../../../src/domain/dogs";
import { runFor } from "../../../src/domain/race";
import { useActiveDog } from "../../../src/features/useActiveDog";
import { isWeb } from "../../../src/platform";
import { requestCamera, runMode } from "../../../src/run/camera";
import { requestLocation } from "../../../src/run/location";
import { loadRun, resumeHref, saveRun, type RunState } from "../../../src/run/runStore";
import { TRACKS, type TrackId } from "../../../src/run/tracks";
import { useApi } from "../../../src/session/session";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { ColourCard } from "../../../src/ui/ColourCard";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { RadioList } from "../../../src/ui/RadioList";
import { Screen } from "../../../src/ui/Screen";
import { colour, space } from "../../../src/ui/tokens";

type DogOut = components["schemas"]["DogOut"];
type Perm = "checking" | "granted" | "denied";

const TRACK_IDS = Object.keys(TRACKS) as TrackId[];
const PROMISE = "One run per dog per race. Once you start, it counts.";
const UNREACHABLE = "Could not reach the server. Check the connection and try again.";

function PermissionRow({ name, state }: { name: string; state: Perm }) {
  const word = state === "checking" ? "Checking" : state === "granted" ? "Allowed" : "Not allowed";
  return (
    <View style={styles.permRow} accessible accessibilityLabel={`${name}: ${word}`}>
      <AppText variant="bodyStrong">{name}</AppText>
      <AppText variant="body">{word}</AppText>
    </View>
  );
}

export default function EnterRace() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const api = useApi();
  const client = useQueryClient();
  const dogs = useDogs();
  const runs = useRuns();
  const active = useActiveDog(dogs.data);

  const web = isWeb();
  const [devReplay, setDevReplay] = useState(false);
  const mode = runMode(web, devReplay);
  const [trackId, setTrackId] = useState<TrackId>("good_5k");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [location, setLocation] = useState<Perm>("checking");
  const [camera, setCamera] = useState<Perm>("checking");
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ text: string; closed?: boolean } | null>(null);
  const busy = useRef(false);
  /** Dogs whose run has already been opened here, so a late second tap cannot start another. */
  const opened = useRef(new Set<string>());

  function askPermissions(): Promise<unknown> {
    return Promise.all([
      requestLocation()
        .catch(() => "denied" as const)
        .then(setLocation),
      requestCamera()
        .catch(() => "denied" as const)
        .then(setCamera),
    ]);
  }
  function checkAgain() {
    setLocation("checking");
    setCamera("checking");
    void askPermissions();
  }
  useEffect(() => {
    if (!web) void askPermissions();
    // Asked once when the screen opens; "Check again" asks after a change in settings.
  }, [web]);

  const allDogs = dogs.data ?? [];
  const hasRun = (dog: DogOut) => runFor(runs.data ?? [], dog.id, slug) !== undefined;
  const free = allDogs.filter((d) => !hasRun(d));
  const dog = free.find((d) => d.id === pickedId) ?? free.find((d) => d.id === active?.id) ?? free[0];

  const needLocation = !web && mode === "gps";
  const locationDenied = needLocation && location === "denied";
  const denied = !web && (camera === "denied" || locationDenied);
  const checking = !web && (camera === "checking" || (needLocation && location === "checking"));
  const reason = !dog
    ? "Every dog has already run this race."
    : denied
      ? locationDenied
        ? "Location is off. Allow it in settings to track the run."
        : "The camera is off. Allow it in settings for the start and finish photos."
      : checking
        ? "Checking permissions."
        : undefined;

  async function addDemoDog() {
    const preset = nextDemoDog(allDogs.map((d) => d.name));
    if (!preset || adding) return;
    setAdding(true);
    setNotice(null);
    try {
      const created = unwrap(await api.POST("/api/v1/dogs", { body: preset }));
      await client.invalidateQueries({ queryKey: qk.dogs() });
      setPickedId(created.id);
    } catch (e) {
      setNotice({ text: problemMessage(asProblem(e)) });
    } finally {
      setAdding(false);
    }
  }

  function freshState(dogId: string, startedAt: string): RunState {
    return {
      raceSlug: slug,
      dogId,
      startedAt,
      mode,
      trackId: mode === "replay" ? trackId : null,
      sentCount: 0,
      points: [],
      queued: [],
      acceptedTotal: 0,
      startSelfieDone: false,
    };
  }

  /** After a lost reply or a 409: the run may exist already, so look before failing. */
  async function recover(chosen: DogOut, problem: Problem): Promise<void> {
    let existing: components["schemas"]["RunSummary"] | undefined;
    let readFailed = false;
    try {
      const list = await client.fetchQuery({
        queryKey: qk.runs(),
        staleTime: 0,
        queryFn: async () => unwrap(await api.GET("/api/v1/runs")),
      });
      existing = runFor(list, chosen.id, slug);
    } catch {
      readFailed = true;
    }
    if (existing?.status === "open") {
      const stored = await loadRun(existing.id);
      const state = stored ?? freshState(chosen.id, existing.started_at);
      if (!stored) await saveRun(existing.id, state);
      opened.current.add(chosen.id);
      router.push(resumeHref(existing.id, "open", state) as Href);
      return;
    }
    if (existing || (problem.type === "already-entered" && !readFailed)) {
      setNotice({ text: problemMessage({ ...problem, type: "already-entered" }) });
      await client.invalidateQueries({ queryKey: qk.dogs() });
      return;
    }
    setNotice({ text: problem.type === "network" || readFailed ? UNREACHABLE : problemMessage(problem) });
  }

  async function start() {
    if (!dog || busy.current || opened.current.has(dog.id)) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    try {
      let created: components["schemas"]["RunOut"];
      try {
        created = unwrap(
          await api.POST("/api/v1/races/{slug}/runs", {
            params: { path: { slug } },
            body: { dog_id: dog.id },
          }),
        );
      } catch (e) {
        const problem = asProblem(e);
        if (problem.type === "window-closed") {
          setNotice({ text: problemMessage(problem), closed: true });
        } else if (problem.type === "network" || problem.type === "already-entered") {
          await recover(dog, problem);
        } else {
          setNotice({ text: problemMessage(problem) });
        }
        return;
      }
      const state = freshState(dog.id, created.started_at);
      await saveRun(created.id, state);
      await client.invalidateQueries({ queryKey: qk.runs() });
      opened.current.add(dog.id);
      router.push(resumeHref(created.id, "open", state) as Href);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const loadFailed = [dogs, runs].find((q) => q.isError);
  const loading = dogs.isPending || runs.isPending;
  const everyDogRan = allDogs.length > 0 && free.length === 0;
  const preset = nextDemoDog(allDogs.map((d) => d.name));
  const askedName = (active ?? allDogs[0])?.name ?? "Your dog";

  return (
    <Screen
      ground="light"
      title="Enter the race"
      bottom={
        <Button
          kind="primary"
          label="Start the run"
          pendingLabel="Starting"
          pending={pending}
          disabled={!dog || denied || checking}
          {...(reason ? { disabledReason: reason } : {})}
          onPress={() => void start()}
        />
      }
    >
      {loadFailed ? (
        <QueryState query={loadFailed} ground="light" placeholder={null}>
          {null}
        </QueryState>
      ) : loading ? (
        <PlaceholderBlock height={150} />
      ) : (
        <>
          <AppText variant="body">{PROMISE}</AppText>
          {everyDogRan ? (
            <ColourCard variant="white">
              <View style={styles.cardBody}>
                <AppText variant="bodyStrong">{`${askedName} has run this one. Add a demo dog to go again.`}</AppText>
                {preset ? (
                  <Button
                    kind="onCard"
                    label={`Add ${preset.name}`}
                    pendingLabel="Adding"
                    pending={adding}
                    onPress={() => void addDemoDog()}
                  />
                ) : null}
              </View>
            </ColourCard>
          ) : null}
          <RadioList
            label="Dog"
            value={dog?.id ?? null}
            onChange={setPickedId}
            options={allDogs.map((d) => ({
              value: d.id,
              title: d.name,
              note: `${d.division}${d.senior ? ", senior" : ""}`,
              disabled: hasRun(d),
              disabledNote: "Already ran this race",
            }))}
          />
          {mode === "replay" ? (
            <View style={styles.group}>
              <AppText variant="h3" role="heading">
                Track to replay
              </AppText>
              <RadioList<TrackId>
                label="Track to replay"
                value={trackId}
                onChange={setTrackId}
                groups={[{ heading: "Or try to break the rules", from: 1 }]}
                options={TRACK_IDS.map((id) => ({
                  value: id,
                  title: TRACKS[id].title,
                  note: TRACKS[id].note,
                }))}
              />
            </View>
          ) : null}
          {!web && __DEV__ ? (
            <View style={styles.toggle}>
              <AppText variant="body">Replay a recorded track</AppText>
              <Switch
                accessibilityRole="switch"
                accessibilityLabel="Replay a recorded track"
                value={devReplay}
                onValueChange={setDevReplay}
                trackColor={{ true: colour.cobalt, false: colour.outline }}
              />
            </View>
          ) : null}
          {!web ? (
            <View style={styles.group}>
              <AppText variant="h3" role="heading">
                Before you start
              </AppText>
              {needLocation ? <PermissionRow name="Location" state={location} /> : null}
              <PermissionRow name="Camera" state={camera} />
              {denied ? (
                <View style={styles.actions}>
                  <Button kind="secondary" label="Open settings" onPress={() => void Linking.openSettings()} />
                  <Button kind="text" label="Check again" onPress={() => checkAgain()} />
                </View>
              ) : null}
            </View>
          ) : null}
          {notice ? (
            <InlineNotice
              kind="error"
              {...(notice.closed
                ? {
                    action: {
                      label: "See the results",
                      onPress: () => router.push({ pathname: "/races/[slug]", params: { slug } }),
                    },
                  }
                : {})}
            >
              {notice.text}
            </InlineNotice>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.s12 },
  cardBody: { gap: space.s12 },
  toggle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.s12 },
  permRow: { flexDirection: "row", justifyContent: "space-between", gap: space.s12 },
  actions: { gap: space.s8, alignItems: "flex-start" },
});
