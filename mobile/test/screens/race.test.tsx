import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import Race from "../../app/(tabs)/race";
import type { components } from "../../src/api/schema";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, openRace, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";

type Run = components["schemas"]["RunSummary"];
type RaceOut = components["schemas"]["RaceOut"];

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": Race,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
  "dogs/new": () => <Text>New dog page</Text>,
  "races/[slug]/index": () => <Text>Race detail page</Text>,
  "races/[slug]/enter": () => <Text>Enter page</Text>,
  "runs/[runId]/result": () => <Text>Result page</Text>,
  "runs/[runId]/live": () => <Text>Live page</Text>,
  "runs/[runId]/selfie": () => <Text>Selfie page</Text>,
};

const RUN_ID = "55555555-5555-4555-8555-555555555555";
const stored = (startSelfieDone: boolean) =>
  AsyncStorage.setItem(
    `run:${RUN_ID}`,
    JSON.stringify({
      raceSlug: openRace.slug,
      dogId: biscuit.id,
      startedAt: "2026-11-28T14:00:00Z",
      mode: "replay",
      trackId: "good_5k",
      sentCount: 100,
      points: [],
      queued: [],
      acceptedTotal: 100,
      startSelfieDone,
    }),
  );

const pastRace: RaceOut = {
  ...openRace,
  slug: "dog-5k-2026-11-20",
  title: "Dog 5K, Nov 20 to Nov 26",
  window_start: "2026-11-20T05:00:00Z",
  window_end: "2026-11-27T05:00:00Z",
  medal_name: "November 5K Medal",
};

const run = (over: Partial<Run> = {}): Run => ({
  id: "55555555-5555-4555-8555-555555555555",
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

function api(over: { open?: RaceOut[]; past?: RaceOut[]; runs?: Run[]; dogs?: unknown[] } = {}) {
  return fakeApi({
    "GET /api/v1/dogs": () => over.dogs ?? [biscuit, pretzel],
    "GET /api/v1/races": ({ query }) =>
      query.get("state") === "past" ? (over.past ?? []) : (over.open ?? [openRace]),
    "GET /api/v1/runs": () => over.runs ?? [],
  });
}

async function open(fake = api()) {
  return renderScreen(routes, { initialUrl: "/race", api: fake, session: live, activeDogId: biscuit.id });
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Race tab", () => {
  test("shows the open race card with distance, medal and the enter action", async () => {
    await open();
    expect(await screen.findByText(openRace.title)).toBeOnTheScreen();
    expect(screen.getByText("5K")).toBeOnTheScreen();
    expect(screen.getByText("November 5K Medal")).toBeOnTheScreen();
    expect(screen.getByText("Race week, open through Thu Dec 3")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Enter with Biscuit" }));
    expect(await screen.findByText("Enter page")).toBeOnTheScreen();
  });

  test("status rows for each dog with a run in the open race", async () => {
    const held = run({ id: "66666666-6666-4666-8666-666666666666", dog_id: pretzel.id, status: "flagged" });
    await open(api({ runs: [run(), held] }));
    expect(await screen.findByText("Biscuit, ranked, 33:44")).toBeOnTheScreen();
    expect(screen.getByText("Pretzel, held for review")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText("Pretzel, held for review"));
    expect(await screen.findByText("Result page")).toBeOnTheScreen();
  });

  test("a run in another race gets no status row", async () => {
    await open(api({ runs: [run({ race_slug: pastRace.slug })] }));
    await screen.findByText(openRace.title);
    expect(screen.queryByText(/Biscuit, ranked/)).toBeNull();
  });

  test("past races are listed with See results and open the detail", async () => {
    await open(api({ past: [pastRace] }));
    expect(await screen.findByText("Past races")).toBeOnTheScreen();
    expect(screen.getByText(pastRace.title)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: /Dog 5K, Nov 20 to Nov 26.*See results/ }));
    expect(await screen.findByText("Race detail page")).toBeOnTheScreen();
  });

  test("the past races section is absent when there are none", async () => {
    await open();
    await screen.findByText(openRace.title);
    expect(screen.queryByText("Past races")).toBeNull();
    expect(screen.queryByText("See results")).toBeNull();
  });

  test("an open run offers to pick it up", async () => {
    await open(api({ runs: [run({ status: "open", elapsed_s: null })] }));
    expect(await screen.findByRole("button", { name: "Pick up the run" })).toBeOnTheScreen();
    expect(screen.getByText("Biscuit, run in progress")).toBeOnTheScreen();
  });

  test("Pick up the run goes back to the live screen once the start selfie is done", async () => {
    await stored(true);
    await open(api({ runs: [run({ status: "open", elapsed_s: null })] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pick up the run" }));
    expect(await screen.findByText("Live page")).toBeOnTheScreen();
  });

  test("Pick up the run goes to the start selfie when nothing is stored", async () => {
    await open(api({ runs: [run({ status: "open", elapsed_s: null })] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pick up the run" }));
    expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
  });

  test("Pick up the run goes to the start selfie when it was not taken yet", async () => {
    await stored(false);
    await open(api({ runs: [run({ status: "open", elapsed_s: null })] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pick up the run" }));
    expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
  });

  test("an open run's status row resumes it too", async () => {
    await stored(true);
    await open(api({ runs: [run({ status: "open", elapsed_s: null })] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Biscuit, run in progress" }));
    expect(await screen.findByText("Live page")).toBeOnTheScreen();
  });

  test("no open race says so and still lists past races", async () => {
    await open(api({ open: [], past: [pastRace] }));
    expect(await screen.findByText("No race is open right now.")).toBeOnTheScreen();
    expect(screen.getByText("Past races")).toBeOnTheScreen();
  });

  test("no dogs offers to add one", async () => {
    await open(api({ dogs: [] }));
    expect(await screen.findByText("Add your dog to enter the race.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Add your dog" }));
    expect(await screen.findByText("New dog page")).toBeOnTheScreen();
  });

  test("a failed past races read shows a notice with retry", async () => {
    let fail = true;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit, pretzel],
      "GET /api/v1/races": ({ query }) =>
        query.get("state") === "past" ? (fail ? problemResponse(500, "server-error") : [pastRace]) : [openRace],
      "GET /api/v1/runs": () => [],
    });
    await open(fake);
    expect(await screen.findByText("Past races could not be loaded.")).toBeOnTheScreen();
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Past races")).toBeOnTheScreen();
  });
});
