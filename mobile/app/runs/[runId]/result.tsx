import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useDogs, useLeaderboard, useRaces, useRun, useRuns, type Board } from "../../../src/api/queries";
import type { components } from "../../../src/api/schema";
import { RouteTrace } from "../../../src/art/RouteTrace";
import { config } from "../../../src/config";
import { badgeSentence, flagCopy } from "../../../src/domain/copy";
import { DIVISIONS } from "../../../src/domain/dogs";
import { distanceLabel, resultView, standingLine } from "../../../src/domain/race";
import { durationText, kmText, paceText, spokenDuration } from "../../../src/domain/units";
import { RewardBox } from "../../../src/features/RewardBox";
import { StandingCard } from "../../../src/features/StandingCard";
import { clearRun, loadRun, resumeHref, type RunState } from "../../../src/run/runStore";
import { announce } from "../../../src/ui/a11y";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../../src/ui/routeTitles";
import { Screen } from "../../../src/ui/Screen";
import { StatusChip } from "../../../src/ui/StatusChip";
import { space } from "../../../src/ui/tokens";

type Entry = components["schemas"]["LeaderboardEntry"];

const PODIUM = /^podium-(toy|small|medium|large|giant|senior)-[1-3]$/;
const MARKERS = new Set(["approved", "rejected"]);
const NEXT_STEPS =
  "A person looks at held runs. If it checks out, it is ranked with this time. Nothing else is needed from you.";

/** Stored points are loaded once; `null` means nothing is stored (or storage could not be read). */
function useStoredRun(runId: string): { loaded: boolean; state: RunState | null } {
  const [stored, setStored] = useState<{ loaded: boolean; state: RunState | null }>({ loaded: false, state: null });
  useEffect(() => {
    let live = true;
    loadRun(runId)
      .catch(() => null)
      .then((state) => {
        if (live) setStored({ loaded: true, state });
      });
    return () => {
      live = false;
    };
  }, [runId]);
  return stored;
}

function validatedLine(state: RunState | null): string {
  const n = state?.acceptedTotal ?? 0;
  return n > 0 ? `Validated from ${n} GPS points and two selfies.` : "Validated from the GPS track and two selfies.";
}

function leaderboardHref(slug: string): Href {
  return { pathname: "/races/[slug]", params: { slug } } as Href;
}

function Reasons({ flags }: { flags: string[] }) {
  const shown = flags.filter((f) => !MARKERS.has(f));
  const lines = shown.length > 0 ? shown.map(flagCopy) : [flagCopy("")];
  return (
    <View style={styles.block}>
      <AppText variant="h3" role="heading" level={2}>
        Why
      </AppText>
      {lines.map((line) => (
        <AppText key={line} variant="body">
          {line}
        </AppText>
      ))}
    </View>
  );
}

function Measured({ elapsedS, distanceM }: { elapsedS: number | null; distanceM: number | null }) {
  if (elapsedS === null && distanceM === null) return null;
  const pace = elapsedS !== null && distanceM !== null ? paceText(elapsedS, distanceM) : null;
  return (
    <View style={styles.block}>
      {elapsedS !== null ? (
        <AppText variant="displayXL" accessibilityLabel={`Time ${spokenDuration(elapsedS)}`}>
          {durationText(elapsedS)}
        </AppText>
      ) : null}
      {distanceM !== null ? <AppText variant="tabular">{`${kmText(distanceM)} km`}</AppText> : null}
      {pace?.perKm ? (
        <AppText variant="small" colour="onNavyMuted">
          {`${pace.perKm} per km, ${pace.perMi} per mile`}
        </AppText>
      ) : null}
    </View>
  );
}

function Placeholder() {
  return <PlaceholderBlock height={160} />;
}

export default function RunResult() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const run = useRun(runId);
  const runs = useRuns();
  const dogs = useDogs();
  const open = useRaces("open");
  const past = useRaces("past");
  const stored = useStoredRun(runId);

  const data = run.data;
  const view = data ? resultView(data) : null;
  const summary = runs.data?.find((r) => r.id === runId);
  const slug = summary?.race_slug ?? "";
  const dog = dogs.data?.find((d) => d.id === summary?.dog_id);
  const dogName = dog?.name ?? "Your dog";
  const race = open.data?.find((r) => r.slug === slug) ?? past.data?.find((r) => r.slug === slug);

  const counted = view === "ranked" || view === "approved";
  const division = DIVISIONS.find((d) => d === data?.division);
  const wantsSlug = counted && slug !== "";
  const divisionBoard = useLeaderboard(slug, division ?? "overall", wantsSlug && division !== undefined);
  const seniorBoard = useLeaderboard(slug, "senior", wantsSlug && data?.senior === true);
  const overallBoard = useLeaderboard(slug, "overall", wantsSlug);

  // An open run goes back to where it was left off.
  const redirected = useRef(false);
  useEffect(() => {
    if (view !== "open" || !stored.loaded || redirected.current) return;
    redirected.current = true;
    router.replace(resumeHref(runId, "open", stored.state) as Href);
  }, [view, stored.loaded, stored.state, runId]);

  // A verdict is final: the on-device points are no longer needed once it has rendered.
  useEffect(() => {
    if (view === null || view === "open" || !stored.loaded) return;
    clearRun(runId).catch(() => {});
  }, [view, stored.loaded, runId]);

  const announced = useRef(false);
  useEffect(() => {
    if (view === "held" && !announced.current) {
      announced.current = true;
      announce("Held for review");
    }
  }, [view]);

  const title = ROUTE_TITLES["/runs/[runId]/result"];
  const failed = [run, runs, dogs].find((q) => q.isError);
  if (failed) {
    return (
      <Screen ground="navy" title={title}>
        <QueryState query={failed} ground="navy" placeholder={null}>
          {null}
        </QueryState>
      </Screen>
    );
  }
  if (!data || !view || view === "open" || runs.isPending || dogs.isPending || !stored.loaded) {
    return (
      <Screen ground="navy" title={title}>
        <Placeholder />
      </Screen>
    );
  }

  const seeBoard = (
    <Button kind="primary" label="See the leaderboard" onPress={() => router.push(leaderboardHref(slug))} />
  );

  if (view === "held") {
    return (
      <Screen
        ground="navy"
        title={title}
        bottom={config.demoMode ? <Button kind="secondary" label="Open the review desk" onPress={() => router.push("/desk")} /> : undefined}
      >
        <AppText variant="h1" role="heading" level={2}>
          Held for review
        </AppText>
        <StatusChip status="held" />
        <AppText variant="body">{`${dogName}, ${summary?.race_title ?? "the race"}`}</AppText>
        <Measured elapsedS={data.elapsed_s} distanceM={data.distance_m} />
        <Reasons flags={data.flags} />
        <View style={styles.block}>
          <AppText variant="h3" role="heading" level={2}>
            What happens next
          </AppText>
          <AppText variant="body">{NEXT_STEPS}</AppText>
        </View>
        {config.demoMode ? <AppText variant="body">In this demo you are also the reviewer.</AppText> : null}
      </Screen>
    );
  }

  if (view === "rejected") {
    return (
      <Screen ground="navy" title={title} bottom={seeBoard}>
        <AppText variant="h1" role="heading" level={2}>
          Not counted
        </AppText>
        <StatusChip status="leftOut" />
        <AppText variant="body">A reviewer looked at this run and left it out of the results.</AppText>
        <AppText variant="body">{`${dogName}, ${summary?.race_title ?? "the race"}`}</AppText>
        <Reasons flags={data.flags} />
      </Screen>
    );
  }

  // Ranked or approved after review.
  const waiting = [divisionBoard, seniorBoard, overallBoard].find((q) => q.isError);
  const boards: [Board, Entry[] | undefined][] = [
    ...(division ? ([[division, divisionBoard.data?.entries]] as [Board, Entry[] | undefined][]) : []),
    ...(data.senior ? ([["senior", seniorBoard.data?.entries]] as [Board, Entry[] | undefined][]) : []),
    ["overall", overallBoard.data?.entries],
  ];
  const boardsReady = boards.every(([, entries]) => entries !== undefined);
  const lines: string[] = [];
  const badges = new Set<string>();
  let breed = "";
  for (const [b, entries] of boards) {
    const mine = entries?.find((e) => e.mine && e.run_id === runId);
    if (!mine || !entries) continue;
    lines.push(standingLine(mine.rank, entries.length, b));
    breed = mine.breed;
    mine.badges.forEach((x) => badges.add(x));
  }
  const badgeList = [...badges];
  for (const b of badgeList) lines.push(badgeSentence(b, breed));
  const podium = badgeList.some((b) => PODIUM.test(b));
  const raceKnown = race !== undefined;
  const points = stored.state?.points ?? [];
  const kmLabel = race ? distanceLabel(race.distance_m) : "5K";

  return (
    <Screen
      ground="navy"
      title={title}
      bottom={
        <View style={styles.buttons}>
          {seeBoard}
          {config.demoMode ? (
            <Button
              kind="secondary"
              label="Now try to break the rules"
              onPress={() => router.push({ pathname: "/races/[slug]/enter", params: { slug } })}
            />
          ) : null}
        </View>
      }
    >
      <AppText variant="h1" role="heading" level={2}>
        {`${dogName} finished the ${kmLabel}`}
      </AppText>
      <StatusChip status="ranked" />
      <Measured elapsedS={data.elapsed_s} distanceM={data.distance_m} />
      {points.length > 1 ? (
        <RouteTrace points={points} ground="navy" view="card" finished distanceM={data.distance_m ?? 0} />
      ) : null}
      {waiting ? (
        <QueryState query={waiting} ground="navy" placeholder={null}>
          {null}
        </QueryState>
      ) : boardsReady ? (
        lines.length > 0 ? <StandingCard dogName={dogName} lines={lines} /> : null
      ) : (
        <PlaceholderBlock height={96} />
      )}
      <AppText variant="body">{validatedLine(stored.state)}</AppText>
      {data.flags.includes("approved") ? <AppText variant="body">{flagCopy("approved")}</AppText> : null}
      {raceKnown ? (
        <RewardBox kind="race" runId={runId} dogName={dogName} medalName={race.medal_name} raceTitle={race.title} podium={podium} />
      ) : open.isError || past.isError ? (
        <InlineNotice kind="error">The reward box could not be loaded. Try again in a moment.</InlineNotice>
      ) : (
        <Placeholder />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.s8 },
  buttons: { gap: space.s12 },
});
