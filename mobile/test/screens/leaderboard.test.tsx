import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, within } from "@testing-library/react-native";
import { Text } from "react-native";
import RaceDetail from "../../app/races/[slug]/index";
import type { components } from "../../src/api/schema";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, openRace, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";

type Run = components["schemas"]["RunSummary"];
type Entry = components["schemas"]["LeaderboardEntry"];
type RaceOut = components["schemas"]["RaceOut"];

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
  "races/[slug]/index": RaceDetail,
  "races/[slug]/enter": () => <Text>Enter page</Text>,
};

const RUN_ID = "55555555-5555-4555-8555-555555555555";
const run = (over: Partial<Run> = {}): Run => ({
  id: RUN_ID,
  race_slug: openRace.slug,
  race_title: openRace.title,
  dog_id: biscuit.id,
  status: "ranked",
  started_at: "2026-11-28T14:00:00Z",
  finished_at: "2026-11-28T14:33:44Z",
  distance_m: 5050,
  elapsed_s: 2024,
  ...over,
});

let n = 0;
const entry = (rank: number, over: Partial<Entry> = {}): Entry => ({
  rank,
  run_id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  mine: false,
  dog_name: `Dog${n}`,
  breed: "Beagle",
  elapsed_s: 1500 + rank * 60,
  badges: [],
  ...over,
});

const mineEntry = (rank: number): Entry =>
  entry(rank, { run_id: RUN_ID, mine: true, dog_name: "Biscuit", breed: "Mixed breed", elapsed_s: 2024 });

type Boards = Partial<Record<string, Entry[]>>;

function api(over: { boards?: Boards; runs?: Run[]; open?: RaceOut[]; past?: RaceOut[] } = {}) {
  const boards: Boards = over.boards ?? {};
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit, pretzel],
    "GET /api/v1/races": ({ query }) =>
      query.get("state") === "past" ? (over.past ?? []) : (over.open ?? [openRace]),
    "GET /api/v1/runs": () => over.runs ?? [],
    "GET /api/v1/races/:slug/leaderboard": ({ query }) => ({
      entries: boards[query.get("board") ?? "overall"] ?? [],
    }),
  });
}

const full = (): Boards => ({
  medium: [entry(1), entry(2), entry(3), mineEntry(4)],
  overall: [entry(1), mineEntry(12)],
  small: [entry(1), entry(2), entry(2), entry(4)],
  senior: [],
});

async function open(fake?: ReturnType<typeof api>, dogId = biscuit.id) {
  return renderScreen(routes, {
    initialUrl: `/races/${openRace.slug}`,
    api: fake ?? api({ boards: full(), runs: [run()] }),
    session: live,
    activeDogId: dogId,
  });
}

const tabNames = (tabs: ReturnType<typeof screen.getAllByRole>) =>
  tabs.map((t) => String(within(t).getByText(/./).props.children));

beforeEach(async () => {
  n = 0;
  await AsyncStorage.clear();
});

describe("Race detail and leaderboard", () => {
  test("opens on the active dog's division with its board first in the picker", async () => {
    await open();
    expect(await screen.findByRole("header", { name: "Race details" })).toBeOnTheScreen();
    const tabs = await screen.findAllByRole("tab");
    expect(tabNames(tabs)).toEqual(["Medium", "Overall", "Toy", "Small", "Large", "Giant", "Senior"]);
    expect(screen.getByRole("tab", { name: "Medium" }).props.accessibilityState.selected).toBe(true);
    expect(await screen.findByLabelText(/^4th\. Biscuit, Mixed breed/)).toBeOnTheScreen();
  });

  test("a senior dog gets Senior second and opens on its division", async () => {
    await open(api({ boards: full(), runs: [] }), pretzel.id);
    const tabs = await screen.findAllByRole("tab");
    expect(tabNames(tabs).slice(0, 3)).toEqual(["Small", "Senior", "Overall"]);
    expect(await screen.findByText("Dog7")).toBeOnTheScreen();
  });

  test("ties render the same rank", async () => {
    await open(api({ boards: full(), runs: [] }), pretzel.id);
    await screen.findByText("Dog7");
    const ranks = screen.getAllByText(/^[0-9]+$/).map((t) => t.props.children);
    expect(ranks).toEqual(["1", "2", "2", "4"]);
    // A list of list items, so a screen reader announces how many rows there are.
    const rows = screen.getAllByLabelText(/^\d+(st|nd|rd|th)\. Dog/);
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.props.role).toBe("listitem");
    type Node = { props: { role?: string }; parent: Node | null };
    let node = rows[0] as unknown as Node | null;
    while (node && node.props.role !== "list") node = node.parent;
    expect(node).not.toBeNull();
  });

  test("shows where the dog stands, division first, from its own entries", async () => {
    await open();
    expect(await screen.findByText("Where Biscuit stands")).toBeOnTheScreen();
    expect(await screen.findByText("4th of 4 in medium")).toBeOnTheScreen();
    expect(screen.getByText("12th of 2 overall")).toBeOnTheScreen();
  });

  test("the lines carry badges in words", async () => {
    const boards: Boards = {
      medium: [{ ...mineEntry(4), badges: ["best-in-breed"] }],
      overall: [mineEntry(12)],
    };
    await open(api({ boards, runs: [run()] }));
    expect(await screen.findByText("4th of 1 in medium")).toBeOnTheScreen();
    expect(screen.getByText("Best in breed: Mixed breed")).toBeOnTheScreen();
  });

  test("a held run says so and does not query the boards for standing", async () => {
    const fake = api({ boards: full(), runs: [run({ status: "flagged" })] });
    await open(fake);
    expect(
      await screen.findByText("Biscuit's run is held for review, so it is not on the boards yet."),
    ).toBeOnTheScreen();
    await screen.findByLabelText(/^4th\. Biscuit/);
    expect(screen.queryByText(/of \d+ overall/)).toBeNull();
    expect(fake.calls.filter((c) => c.path.endsWith("/leaderboard"))).toHaveLength(1);
  });

  test("an empty senior board shows its line", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("tab", { name: "Senior" }));
    expect(
      await screen.findByText("No senior dogs have finished yet. The first one in takes the top spot."),
    ).toBeOnTheScreen();
  });

  test("an open race says results move", async () => {
    await open();
    expect(await screen.findByText("Results move until the race week ends.")).toBeOnTheScreen();
  });

  test("a sticky Enter with Biscuit shows when Biscuit has no run", async () => {
    await open(api({ boards: full(), runs: [] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Enter with Biscuit" }));
    expect(await screen.findByText("Enter page")).toBeOnTheScreen();
  });

  test("no Enter button once the dog has a run", async () => {
    await open();
    await screen.findByText("Where Biscuit stands");
    expect(screen.queryByRole("button", { name: /^Enter with/ })).toBeNull();
  });

  test("a past race shows results without the open-race note or Enter", async () => {
    const past: RaceOut = {
      ...openRace,
      slug: "dog-5k-2026-11-20",
      title: "Dog 5K, Nov 20 to Nov 26",
      window_end: "2026-11-27T05:00:00Z",
    };
    await renderScreen(routes, {
      initialUrl: `/races/${past.slug}`,
      api: api({ boards: full(), open: [openRace], past: [past] }),
      session: live,
      activeDogId: biscuit.id,
    });
    expect(await screen.findByText(past.title)).toBeOnTheScreen();
    expect(await screen.findByText("Race week ended Thu Nov 26")).toBeOnTheScreen();
    expect(screen.queryByText("Results move until the race week ends.")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Enter with/ })).toBeNull();
  });

  test("an unknown race says it was not found", async () => {
    await renderScreen(routes, {
      initialUrl: "/races/nope",
      api: api(),
      session: live,
      activeDogId: biscuit.id,
    });
    expect(await screen.findByText("That race was not found.")).toBeOnTheScreen();
  });

  test("a failed standing read shows the error and Try again refetches it", async () => {
    let fail = true;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit, pretzel],
      "GET /api/v1/races": ({ query }) => (query.get("state") === "past" ? [] : [openRace]),
      "GET /api/v1/runs": () => [run()],
      "GET /api/v1/races/:slug/leaderboard": ({ query }) => {
        const board = query.get("board") ?? "overall";
        if (board === "overall" && fail) return problemResponse(500, "server-error");
        return { entries: board === "medium" ? [mineEntry(4)] : [mineEntry(12)] };
      },
    });
    await open(fake);
    await screen.findByLabelText(/^4th\. Biscuit/);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("Where Biscuit stands")).toBeNull();
    fail = false;
    await fireEvent.press(retry);
    expect(await screen.findByText("12th of 1 overall")).toBeOnTheScreen();
  });

  test("a failed runs read shows an error, not the Enter button, and retry recovers", async () => {
    let fail = true;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit, pretzel],
      "GET /api/v1/races": ({ query }) => (query.get("state") === "past" ? [] : [openRace]),
      "GET /api/v1/runs": () => (fail ? problemResponse(500, "server-error") : [run()]),
      "GET /api/v1/races/:slug/leaderboard": () => ({ entries: [mineEntry(4)] }),
    });
    await open(fake);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByRole("button", { name: /^Enter with/ })).toBeNull();
    fail = false;
    await fireEvent.press(retry);
    expect(await screen.findByText("Where Biscuit stands")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Enter with/ })).toBeNull();
  });

  test("a failed dogs read shows an error with retry", async () => {
    let fail = true;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => (fail ? problemResponse(500, "server-error") : [biscuit, pretzel]),
      "GET /api/v1/races": ({ query }) => (query.get("state") === "past" ? [] : [openRace]),
      "GET /api/v1/runs": () => [],
      "GET /api/v1/races/:slug/leaderboard": () => ({ entries: [] }),
    });
    await open(fake);
    const retry = await screen.findByRole("button", { name: "Try again" });
    fail = false;
    await fireEvent.press(retry);
    expect(await screen.findByRole("button", { name: "Enter with Biscuit" })).toBeOnTheScreen();
  });
});
