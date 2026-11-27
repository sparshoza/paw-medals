import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import type { components } from "../../../src/api/schema";
import { useDogs, useLeaderboard, useRaces, useRuns } from "../../../src/api/queries";
import { DIVISIONS, type Division } from "../../../src/domain/dogs";
import { standingItems } from "../../../src/domain/copy";
import { boardOrder, runFor, type Board } from "../../../src/domain/race";
import { BoardPicker } from "../../../src/features/BoardPicker";
import { LeaderboardRow } from "../../../src/features/LeaderboardRow";
import { RaceHeader } from "../../../src/features/RaceCard";
import { StandingCard } from "../../../src/features/StandingCard";
import { useActiveDog } from "../../../src/features/useActiveDog";
import { AppText } from "../../../src/ui/AppText";
import { Button } from "../../../src/ui/Button";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { Screen } from "../../../src/ui/Screen";
import { space } from "../../../src/ui/tokens";

type DogOut = components["schemas"]["DogOut"];
type Entry = components["schemas"]["LeaderboardEntry"];
type RunSummary = components["schemas"]["RunSummary"];

const FALLBACK_BOARDS: Board[] = ["overall", ...DIVISIONS, "senior"];
const PLACEHOLDER_ROWS = 8;

/** The API types a division as a plain string; narrow it to the known five. */
function divisionOf(dog: DogOut): Division | undefined {
  return DIVISIONS.find((d) => d === dog.division);
}

function emptyLine(board: Board): string {
  const who = board === "overall" ? "dogs" : `${board} dogs`;
  return `No ${who} have finished yet. The first one in takes the top spot.`;
}

function Rows({ slug, board }: { slug: string; board: Board }) {
  const query = useLeaderboard(slug, board);
  return (
    <QueryState
      query={query}
      ground="light"
      placeholder={
        <View style={{ gap: space.s4 }}>
          {Array.from({ length: PLACEHOLDER_ROWS }, (_, i) => (
            <PlaceholderBlock key={i} height={64} />
          ))}
        </View>
      }
    >
      {query.data && query.data.entries.length === 0 ? (
        <InlineNotice kind="info">{emptyLine(board)}</InlineNotice>
      ) : (
        <View role="list">
          {(query.data?.entries ?? []).map((entry, index) => (
            <LeaderboardRow key={entry.run_id} entry={entry} board={board} index={index} />
          ))}
        </View>
      )}
    </QueryState>
  );
}

/** The dog's own entries (mine, same run id) on the boards it is on, division first. */
function Standing({ slug, dog, run }: { slug: string; dog: DogOut; run: RunSummary }) {
  const ranked = run.status === "ranked";
  const own = divisionOf(dog);
  const division = useLeaderboard(slug, own ?? "overall", ranked && own !== undefined);
  const senior = useLeaderboard(slug, "senior", ranked && dog.senior);
  const overall = useLeaderboard(slug, "overall", ranked);

  if (!ranked) return <StandingCard dogName={dog.name} lines={[]} held={run.status === "flagged"} />;

  const failedRead = [division, senior, overall].find((q) => q.isError);
  if (failedRead) {
    return (
      <QueryState query={failedRead} ground="light" placeholder={null}>
        {null}
      </QueryState>
    );
  }

  const boards: [Board, Entry[] | undefined][] = [
    ...(own ? ([[own, division.data?.entries]] as [Board, Entry[] | undefined][]) : []),
    ...(dog.senior ? ([["senior", senior.data?.entries]] as [Board, Entry[] | undefined][]) : []),
    ["overall", overall.data?.entries],
  ];
  if (boards.some(([, entries]) => entries === undefined)) return <PlaceholderBlock height={96} />;

  const standings: { board: Board; rank: number; total: number }[] = [];
  const badges = new Set<string>();
  let breed = "";
  for (const [board, entries] of boards) {
    const mine = entries?.find((e) => e.mine && e.run_id === run.id);
    if (!mine || !entries) continue;
    standings.push({ board, rank: mine.rank, total: entries.length });
    breed = mine.breed;
    mine.badges.forEach((b) => badges.add(b));
  }
  const lines = standingItems(standings, [...badges], breed);
  if (lines.length === 0) return null;
  return <StandingCard dogName={dog.name} lines={lines} />;
}

export default function RaceDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const open = useRaces("open");
  const past = useRaces("past");
  const dogs = useDogs();
  const runs = useRuns();
  const dog = useActiveDog(dogs.data);
  // The pick belongs to one dog: switching dogs goes back to that dog's own division.
  const [pick, setPick] = useState<{ dogId: string | undefined; board: Board } | null>(null);

  const openRace = open.data?.find((r) => r.slug === slug);
  const race = openRace ?? past.data?.find((r) => r.slug === slug);
  // Dogs and runs decide the default board and the Enter button, so wait for them.
  const loading = open.isPending || past.isPending || dogs.isPending || runs.isPending;
  const failed = [open, past, dogs, runs].find((q) => q.isError) ?? null;

  const own = dog ? divisionOf(dog) : undefined;
  const boards = dog && own ? boardOrder(own, dog.senior) : FALLBACK_BOARDS;
  const picked = pick && pick.dogId === dog?.id ? pick.board : null;
  const board = picked ?? (boards[0] as Board);
  const run = dog && race ? runFor(runs.data ?? [], dog.id, race.slug) : undefined;
  const canEnter = openRace !== undefined && dog !== undefined && runs.data !== undefined && !run;

  return (
    <Screen
      ground="light"
      title="Race details"
      bottom={
        canEnter && dog ? (
          <Button
            kind="primary"
            label={`Enter with ${dog.name}`}
            onPress={() =>
              router.push({ pathname: "/races/[slug]/enter", params: { slug: openRace.slug } })
            }
          />
        ) : undefined
      }
    >
      {failed ? (
        <QueryState query={failed} ground="light" placeholder={null}>
          {null}
        </QueryState>
      ) : loading ? (
        <PlaceholderBlock height={150} />
      ) : !race ? (
        <InlineNotice kind="info">That race was not found.</InlineNotice>
      ) : (
        <>
          <RaceHeader race={race} ended={openRace === undefined} />
          {openRace ? <AppText variant="body">Results move until the race week ends.</AppText> : null}
          {dog && run ? <Standing slug={race.slug} dog={dog} run={run} /> : null}
          <BoardPicker boards={boards} value={board} onChange={(b) => setPick({ dogId: dog?.id, board: b })} />
          <Rows slug={race.slug} board={board} />
        </>
      )}
    </Screen>
  );
}
