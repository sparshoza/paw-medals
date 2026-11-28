import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import RunResult from "../../app/runs/[runId]/result";
import { announce } from "../../src/ui/a11y";
import { fakeApi } from "../fakeApi";
import { biscuit, openRace, pretzel, session } from "../fixtures";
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
const summary = (dogId: string, status: string) => ({
  id: RUN,
  race_slug: openRace.slug,
  race_title: openRace.title,
  dog_id: dogId,
  status,
  started_at: "2026-11-28T14:00:00Z",
  finished_at: "2026-11-28T14:33:44Z",
  distance_m: 5004,
  elapsed_s: 2024,
});
const runOut = (over: Record<string, unknown> = {}) => ({
  id: RUN,
  division: "medium",
  senior: false,
  started_at: "2026-11-28T14:00:00Z",
  status: "ranked",
  distance_m: 5004,
  elapsed_s: 2024,
  flags: [],
  ...over,
});
const entry = (rank: number, badges: string[] = []) => ({
  rank,
  run_id: RUN,
  mine: true,
  dog_name: "Biscuit",
  breed: "Mixed breed",
  elapsed_s: 2024,
  badges,
});
const other = (rank: number) => ({ ...entry(rank), run_id: `other-${rank}`, mine: false });
const rows = (n: number, mine: ReturnType<typeof entry>) => [
  ...Array.from({ length: mine.rank - 1 }, (_, i) => other(i + 1)),
  mine,
  ...Array.from({ length: n - mine.rank }, (_, i) => other(mine.rank + 1 + i)),
];

const routes = {
  "runs/[runId]/result": RunResult,
  "runs/[runId]/live": () => <Text>Live page</Text>,
  "runs/[runId]/selfie": () => <Text>Start selfie page</Text>,
  "races/[slug]/index": () => <Text>Leaderboard page</Text>,
  "races/[slug]/enter": () => <Text>Enter page</Text>,
  desk: () => <Text>Desk page</Text>,
  index: () => <Text>Landing</Text>,
};

function board(entries: (b: string | null) => unknown[]) {
  return { "GET /api/v1/races/:slug/leaderboard": ({ query }: { query: URLSearchParams }) => ({ entries: entries(query.get("board")) }) };
}

function apiWith(run: unknown, over: Record<string, unknown> = {}, dog = biscuit, status = "ranked") {
  return fakeApi({
    "GET /api/v1/runs/:id": () => run,
    "GET /api/v1/runs": () => [summary(dog.id, status)],
    "GET /api/v1/dogs": () => [dog],
    "GET /api/v1/races": () => [openRace],
    ...board((b) => (b === "overall" ? rows(38, entry(12)) : rows(9, entry(4)))),
    ...over,
  });
}

const stored = {
  raceSlug: openRace.slug,
  dogId: biscuit.id,
  startedAt: "2026-11-28T14:00:00Z",
  mode: "gps",
  trackId: null,
  sentCount: 507,
  points: [],
  queued: [],
  acceptedTotal: 507,
  startSelfieDone: true,
};

async function open(api: ReturnType<typeof fakeApi>, state: unknown = stored) {
  if (state) await AsyncStorage.setItem(`run:${RUN}`, JSON.stringify(state));
  return renderScreen(routes, { initialUrl: `/runs/${RUN}/result`, api, session: live });
}

const leaderboardCalls = (api: ReturnType<typeof fakeApi>) => api.calls.filter((c) => c.path.endsWith("/leaderboard"));
const flaggedRun = (flags: string[]) => runOut({ status: "flagged", flags });

beforeEach(async () => {
  (announce as jest.Mock).mockClear();
  (AsyncStorage.removeItem as jest.Mock).mockClear();
  await AsyncStorage.clear();
});

test("ranked: heading, time, chip, validated line, reward box and buttons", async () => {
  const api = apiWith(runOut());
  await open(api);
  const h1 = await screen.findByRole("header", { name: "Biscuit finished the 5K" });
  // One heading on the moment screen, no generic "Run result" label above it.
  expect(h1.props["aria-level"]).toBe(1);
  expect(screen.queryByRole("header", { name: "Run result" })).toBeNull();
  // The result time is at the display size (46), not the live clock's 64.
  expect(StyleSheet.flatten(screen.getByText("33:44").props.style).fontSize).toBe(46);
  expect(await screen.findByText("4th of 9 in medium")).toBeTruthy();
  expect(screen.getByText("12th of 38 overall")).toBeTruthy();
  expect(screen.getByLabelText("Ranked")).toBeTruthy();
  expect(screen.getByText("Validated from 507 GPS points and two selfies.")).toBeTruthy();
  expect(await screen.findByText("Reward box podium=false")).toBeTruthy();
  expect(screen.getByRole("button", { name: "See the leaderboard" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Now try to break the rules" })).toBeTruthy();
  expect(screen.queryByText(/cheat|fraud|caught/i)).toBeNull();
  const boards = leaderboardCalls(api).map((c) => c.path);
  expect(boards).toHaveLength(2);
});

test("ranked: the division standing is listed before the overall one", async () => {
  await open(apiWith(runOut()));
  await screen.findByText("4th of 9 in medium");
  const text = JSON.stringify(screen.toJSON());
  expect(text.indexOf("4th of 9 in medium")).toBeLessThan(text.indexOf("12th of 38 overall"));
});

test("ranked: without a stored count the line names the GPS track", async () => {
  await open(apiWith(runOut()), null);
  expect(await screen.findByText("Validated from the GPS track and two selfies.")).toBeTruthy();
});

test("ranked: a senior podium run reads the senior board and marks the reward box", async () => {
  const api = apiWith(
    runOut({ division: "small", senior: true }),
    board((b) =>
      b === "senior"
        ? rows(3, entry(2, ["podium-senior-2"]))
        : b === "small"
          ? rows(5, entry(3))
          : rows(38, entry(12, ["podium-senior-2"])),
    ),
    pretzel,
  );
  await open(api);
  expect(await screen.findByText("2nd of 3 in senior")).toBeTruthy();
  // The senior podium says the same as the senior standing, so it is merged into that line.
  expect(screen.queryByText("2nd place, senior board")).toBeNull();
  expect(leaderboardCalls(api)).toHaveLength(3);
  expect(await screen.findByText("Reward box podium=true")).toBeTruthy();
});

test("ranked: best in breed alone is not a podium", async () => {
  await open(apiWith(runOut(), board((b) => (b === "overall" ? rows(38, entry(12, ["best-in-breed"])) : rows(9, entry(4, ["best-in-breed"]))))));
  expect(await screen.findByText("Best in breed: Mixed breed")).toBeTruthy();
  expect(await screen.findByText("Reward box podium=false")).toBeTruthy();
});

test("ranked: the demo button goes to the enter screen", async () => {
  await open(apiWith(runOut()));
  // Brief 4.15: a secondary button (outlined), not an underlined text button.
  const label = await screen.findByText("Now try to break the rules");
  expect(StyleSheet.flatten(label.props.style).textDecorationLine).toBe("none");
  await fireEvent.press(await screen.findByRole("button", { name: "Now try to break the rules" }));
  expect(await screen.findByText("Enter page")).toBeTruthy();
});

test("ranked: See the leaderboard opens the race", async () => {
  await open(apiWith(runOut()));
  // Sharing the photo is the one filled button; the leaderboard follows as an outline.
  const board = StyleSheet.flatten((await screen.findByRole("button", { name: "See the leaderboard" })).props.style);
  expect(board.borderWidth).toBe(1.5);
  expect(board.backgroundColor).toBe("transparent");
  await fireEvent.press(await screen.findByRole("button", { name: "See the leaderboard" }));
  expect(await screen.findByText("Leaderboard page")).toBeTruthy();
});

test("stored run state is cleared once the verdict has rendered", async () => {
  await open(apiWith(runOut()));
  await screen.findByText("Validated from 507 GPS points and two selfies.");
  await waitFor(() => expect(AsyncStorage.removeItem).toHaveBeenCalledWith(`run:${RUN}`));
  expect(await AsyncStorage.getItem(`run:${RUN}`)).toBeNull();
  expect(screen.getByText("Validated from 507 GPS points and two selfies.")).toBeTruthy();
});

test("held: reason, next steps, review desk, no rank, no reward, one announcement", async () => {
  const api = apiWith(flaggedRun(["teleport"]), {}, biscuit, "flagged");
  await open(api);
  expect(await screen.findByRole("header", { name: "Held for review" })).toBeTruthy();
  expect(screen.getByLabelText("Held")).toBeTruthy();
  expect(screen.getByRole("header", { name: "Why" })).toBeTruthy();
  expect(screen.getByText("The track jumps further in a few seconds than anyone can run.")).toBeTruthy();
  expect(screen.getByRole("header", { name: "What happens next" })).toBeTruthy();
  expect(
    screen.getByText("A person looks at held runs. If it checks out, it is ranked with this time. Nothing else is needed from you."),
  ).toBeTruthy();
  expect(screen.getByText("In this demo you are also the reviewer.")).toBeTruthy();
  expect((await screen.findByRole("header", { name: "Held for review" })).props["aria-level"]).toBe(1);
  expect(StyleSheet.flatten(screen.getByText("33:44").props.style).fontSize).toBe(46);
  expect(screen.queryByText(/Reward box/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Share the photo" })).toBeNull();
  expect(screen.queryByText(/ of \d+ /)).toBeNull();
  expect(leaderboardCalls(api)).toHaveLength(0);
  expect(announce).toHaveBeenCalledTimes(1);
  expect(announce).toHaveBeenCalledWith("Held for review");
  expect(screen.queryByText(/cheat|fraud|caught/i)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Open the review desk" }));
  expect(await screen.findByText("Desk page")).toBeTruthy();
});

test("held: two flags with the same reason line show it once, with no duplicate key warning", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    await open(apiWith(flaggedRun(["new-check-a", "new-check-b"]), {}, biscuit, "flagged"));
    expect(await screen.findByRole("header", { name: "Held for review" })).toBeTruthy();
    expect(screen.getAllByText("This run needs a closer look.")).toHaveLength(1);
    expect(errors.mock.calls.filter((c) => /same key/i.test(String(c[0])))).toEqual([]);
  } finally {
    errors.mockRestore();
  }
});

test("rejected: not counted with only the leaderboard action", async () => {
  await open(apiWith(flaggedRun(["teleport", "rejected"]), {}, biscuit, "flagged"));
  expect(await screen.findByRole("header", { name: "Not counted" })).toBeTruthy();
  expect(screen.getByText("A reviewer looked at this run and left it out of the results.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "See the leaderboard" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Open the review desk" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Now try to break the rules" })).toBeNull();
  expect(screen.queryByText(/Reward box/)).toBeNull();
});

test("approved: the ranked layout with the reviewer line", async () => {
  await open(apiWith(runOut({ flags: ["teleport", "approved"] })));
  expect(await screen.findByRole("header", { name: "Biscuit finished the 5K" })).toBeTruthy();
  expect(screen.getByText("Checked by a reviewer and counted.")).toBeTruthy();
  expect(await screen.findByText("Reward box podium=false")).toBeTruthy();
  expect(screen.queryByText("The track jumps further in a few seconds than anyone can run.")).toBeNull();
});

test("open: goes to the live screen when the start selfie is done", async () => {
  await open(apiWith(runOut({ status: "open", elapsed_s: null, distance_m: null }), {}, biscuit, "open"));
  expect(await screen.findByText("Live page")).toBeTruthy();
});

test("open: goes to the start selfie when it is not done", async () => {
  await open(apiWith(runOut({ status: "open", elapsed_s: null, distance_m: null }), {}, biscuit, "open"), {
    ...stored,
    startSelfieDone: false,
  });
  expect(await screen.findByText("Start selfie page")).toBeTruthy();
});
