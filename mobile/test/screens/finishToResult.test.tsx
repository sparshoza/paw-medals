import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { Text } from "react-native";
import RunResult from "../../app/runs/[runId]/result";
import RunSelfie from "../../app/runs/[runId]/selfie";
import { useLeaderboard } from "../../src/api/queries";
import { fakeApi } from "../fakeApi";
import { biscuit, openRace, session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: () => true }));
jest.mock("../../src/ui/a11y", () => ({ announce: jest.fn() }));
jest.mock("../../src/config", () => ({
  config: new Proxy({}, { get: (_t, k) => (k === "demoMode" ? true : "") }),
}));
jest.mock("../../src/features/RewardBox", () => ({
  RewardBox: (p: { podium?: boolean }) => {
    const { Text: T } = jest.requireActual("react-native");
    return <T>{`Reward box podium=${String(p.podium === true)}`}</T>;
  },
}));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const RUN = "55555555-5555-4555-8555-555555555555";
const SELFIE = { selfie_id: "66666666-6666-4666-8666-666666666666", taken_at: "2026-11-28T14:33:44Z" };

const other = (rank: number) => ({
  rank,
  run_id: `other-${rank}`,
  mine: false,
  dog_name: `Dog ${rank}`,
  breed: "Beagle",
  elapsed_s: 1500 + rank,
  badges: [],
});
const mine = (rank: number, badges: string[]) => ({
  rank,
  run_id: RUN,
  mine: true,
  dog_name: "Biscuit",
  breed: "Mixed breed",
  elapsed_s: 1400,
  badges,
});

/**
 * Something already on screen (the race page, a card) reads the boards before the run finishes,
 * so they sit in the cache, fresh, without this run. Kept mounted across selfie and result.
 */
function RunLayout() {
  useLeaderboard(openRace.slug, "overall");
  useLeaderboard(openRace.slug, "medium");
  return <Stack screenOptions={{ headerShown: false }} />;
}

const routes = {
  "runs/[runId]/_layout": RunLayout,
  "runs/[runId]/selfie": RunSelfie,
  "runs/[runId]/result": RunResult,
  "runs/[runId]/live": () => <Text>Live page</Text>,
  "races/[slug]/index": () => <Text>Leaderboard page</Text>,
  index: () => <Text>Landing</Text>,
};

function api() {
  let finished = false;
  const client = fakeApi({
    "POST /api/v1/demo/selfies": () => SELFIE,
    "POST /api/v1/runs/:id/finish": () => {
      finished = true;
      return {};
    },
    "GET /api/v1/runs/:id": () => ({
      id: RUN,
      division: "medium",
      senior: false,
      started_at: "2026-11-28T14:00:00Z",
      status: finished ? "ranked" : "open",
      distance_m: 5004,
      elapsed_s: 1400,
      flags: [],
    }),
    "GET /api/v1/runs": () => [
      {
        id: RUN,
        race_slug: openRace.slug,
        race_title: openRace.title,
        dog_id: biscuit.id,
        status: finished ? "ranked" : "open",
        started_at: "2026-11-28T14:00:00Z",
        finished_at: finished ? "2026-11-28T14:23:20Z" : null,
        distance_m: finished ? 5004 : null,
        elapsed_s: finished ? 1400 : null,
      },
    ],
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/races": () => [openRace],
    "GET /api/v1/races/:slug/leaderboard": ({ query }) => {
      const others = [other(1), other(2), other(3)];
      if (!finished) return { entries: others };
      const badge = query.get("board") === "medium" ? ["podium-medium-1"] : [];
      return { entries: [mine(1, badge), ...others.map((o) => ({ ...o, rank: o.rank + 1 }))] };
    },
  });
  return client;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem(
    `run:${RUN}`,
    JSON.stringify({
      raceSlug: openRace.slug,
      dogId: biscuit.id,
      startedAt: "2026-11-28T14:00:00Z",
      mode: "replay",
      trackId: "good_5k",
      sentCount: 507,
      points: [],
      queued: [],
      acceptedTotal: 507,
      startSelfieDone: true,
    }),
  );
});

test("a run that has just finished shows its standing and podium at once, not a stale board", async () => {
  const client = api();
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=finish`, api: client, session: live });
  // The boards were read before the finish and hold only the other dogs.
  await screen.findByRole("button", { name: "Use a demo photo" });
  await fireEvent.press(screen.getByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByRole("header", { name: "Biscuit finished the 5K" })).toBeTruthy();
  expect(await screen.findByText("1st of 4 in medium")).toBeTruthy();
  expect(screen.getByText("1st of 4 overall")).toBeTruthy();
  expect(await screen.findByText("Reward box podium=true")).toBeTruthy();
});
