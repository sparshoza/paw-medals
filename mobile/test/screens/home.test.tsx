import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import Home from "../../app/(tabs)/home";
import { DogChip } from "../../src/features/DogChip";
import { RaceCard } from "../../src/features/RaceCard";
import { greeting } from "../../src/domain/copy";
import type { components } from "../../src/api/schema";
import { fakeApi } from "../fakeApi";
import { biscuit, openRace, personaEnrollment, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";

type Run = components["schemas"]["RunSummary"];

let mockDemo = true;
jest.mock("../../src/config", () => ({
  config: new Proxy({}, { get: (_t, k) => (k === "demoMode" ? mockDemo : "") }),
}));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": Home,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
  "walks/track": () => <Text>Track page</Text>,
  "walks/new": () => <Text>New walk page</Text>,
  "dogs/new": () => <Text>New dog page</Text>,
  "challenges/index": () => <Text>Challenges page</Text>,
  "races/[slug]/index": () => <Text>Race detail page</Text>,
  "enrollments/[enrollmentId]/index": () => <Text>Stamp detail page</Text>,
  "enrollments/[enrollmentId]/finish": () => <Text>Finish page</Text>,
  "enrollments/[enrollmentId]/reward": () => <Text>Reward page</Text>,
  "runs/[runId]/live": () => <Text>Live page</Text>,
  "runs/[runId]/selfie": () => <Text>Selfie page</Text>,
  "runs/[runId]/result": () => <Text>Result page</Text>,
};

const run = (over: Partial<Run> = {}): Run => ({
  id: "55555555-5555-4555-8555-555555555555",
  race_slug: openRace.slug,
  race_title: openRace.title,
  dog_id: biscuit.id,
  status: "open",
  started_at: "2026-11-28T14:00:00Z",
  finished_at: null,
  distance_m: null,
  elapsed_s: null,
  ...over,
});

function api(
  over: {
    dogs?: unknown[];
    enrollments?: unknown[];
    races?: unknown[];
    runs?: unknown[];
  } = {},
) {
  return fakeApi({
    "GET /api/v1/dogs": () => over.dogs ?? [biscuit, pretzel],
    "GET /api/v1/enrollments": () => over.enrollments ?? [personaEnrollment],
    "GET /api/v1/races": () => over.races ?? [openRace],
    "GET /api/v1/runs": () => over.runs ?? [],
  });
}

async function open(fake = api(), activeDogId: string | undefined = biscuit.id) {
  return renderScreen(routes, {
    initialUrl: "/home",
    api: fake,
    session: live,
    ...(activeDogId ? { activeDogId } : {}),
  });
}

beforeEach(async () => {
  mockDemo = true;
  await AsyncStorage.clear();
});

describe("Home tab", () => {
  test("shows the greeting, the dog chip, the stamp card and the race card", async () => {
    await open();
    expect(
      await screen.findByRole("header", { name: greeting(new Date().getHours()) }),
    ).toBeOnTheScreen();
    expect(await screen.findByText("Biscuit")).toBeOnTheScreen();
    expect(screen.getByText("medium")).toBeOnTheScreen();
    expect(await screen.findByText("62.4")).toBeOnTheScreen();
    expect(screen.getByText("/ 100 mi")).toBeOnTheScreen();
    expect(screen.getByText("4 stamps to your medal")).toBeOnTheScreen();
    expect(screen.getByText("Biscuit has 37.6 miles to go")).toBeOnTheScreen();
    expect(await screen.findByText("Race week, open through Thu Dec 3")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Enter" })).toBeOnTheScreen();
  });

  test("an open run reads Pick up the run and goes back to the live screen", async () => {
    await AsyncStorage.setItem(
      `run:${run().id}`,
      JSON.stringify({
        raceSlug: openRace.slug,
        dogId: biscuit.id,
        startedAt: "2026-11-28T14:00:00Z",
        mode: "gps",
        trackId: null,
        sentCount: 0,
        points: [],
        queued: [],
        acceptedTotal: 0,
        startSelfieDone: true,
      }),
    );
    await open(api({ runs: [run()] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pick up the run" }));
    expect(await screen.findByText("Live page")).toBeOnTheScreen();
  });

  test("an open run with nothing stored picks up at the start selfie", async () => {
    await open(api({ runs: [run()] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Pick up the run" }));
    expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
  });

  test("a flagged run reads See the result with a Held chip", async () => {
    await open(api({ runs: [run({ status: "flagged" })] }));
    expect(await screen.findByRole("button", { name: "See the result" })).toBeOnTheScreen();
    expect(screen.getByLabelText("Held")).toBeOnTheScreen();
  });

  test("another dog's run does not change the active dog's button", async () => {
    await open(api({ runs: [run({ dog_id: pretzel.id })] }));
    expect(await screen.findByRole("button", { name: "Enter" })).toBeOnTheScreen();
  });

  test("lists enrollments nearest to finishing first", async () => {
    const far = {
      ...personaEnrollment,
      id: "66666666-6666-4666-8666-666666666666",
      challenge_slug: "miles-50",
      title: "50 Mile Challenge",
      progress_m: 8047,
      goal_m: 80467,
      stamps_earned: 1,
      stamps_total: 5,
    };
    await open(api({ enrollments: [far, personaEnrollment] }));
    await screen.findByText("100 Mile Challenge");
    const titles = screen
      .getAllByRole("header")
      .map((h) => h.props.children)
      .filter((t: unknown) => typeof t === "string" && t.includes("Challenge"));
    expect(titles).toEqual(["100 Mile Challenge", "50 Mile Challenge"]);
  });

  test("a reached goal offers the finish selfie", async () => {
    const done = { ...personaEnrollment, progress_m: 160934, stamps_earned: 10 };
    await open(api({ enrollments: [done] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Take the finish selfie" }));
    expect(await screen.findByText("Finish page")).toBeOnTheScreen();
  });

  test("a finished enrollment offers the reward box", async () => {
    const done = {
      ...personaEnrollment,
      progress_m: 160934,
      stamps_earned: 10,
      finished_at: "2026-11-28T10:00:00Z",
    };
    await open(api({ enrollments: [done] }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open the reward box" }));
    expect(await screen.findByText("Reward page")).toBeOnTheScreen();
  });

  test("an unfinished card opens the stamp card detail when pressed", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: /100 Mile Challenge/ }));
    expect(await screen.findByText("Stamp detail page")).toBeOnTheScreen();
  });

  test("the dog switcher lists every dog and choosing Pretzel stores the active dog", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: /Biscuit.*Switch dog/ }));
    expect(await screen.findByRole("radio", { name: /Pretzel/ })).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: /Biscuit/ })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("radio", { name: /Pretzel/ }));
    expect(await screen.findByRole("button", { name: /Pretzel.*Switch dog/ })).toBeOnTheScreen();
    expect(screen.getByText("Senior")).toBeOnTheScreen();
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem("activeDog")) ?? "null")).toBe(pretzel.id),
    );
  });

  test("DogChip renders an 80 character name in full without a line limit", async () => {
    const name = "B".repeat(80);
    await renderScreen(
      { ...routes, "(tabs)/home": () => <DogChip dog={{ ...biscuit, name }} /> },
      { initialUrl: "/home", api: fakeApi({}), session: live },
    );
    const text = await screen.findByText(name);
    expect(text.props.numberOfLines).toBeUndefined();
  });

  test("no dogs asks who is walking and offers to add one", async () => {
    await open(api({ dogs: [] }), undefined);
    expect(await screen.findByText("Who is walking with you?")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Add your dog" }));
    expect(await screen.findByText("New dog page")).toBeOnTheScreen();
  });

  test("a dog without an enrollment is offered a challenge", async () => {
    await open(api({ enrollments: [] }));
    expect(await screen.findByText("Pick a challenge")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "See the challenges" }));
    expect(await screen.findByText("Challenges page")).toBeOnTheScreen();
  });

  test("no open race says so", async () => {
    await open(api({ races: [] }));
    expect(
      await screen.findByText("No race is open right now. Past results are in the Race tab."),
    ).toBeOnTheScreen();
  });

  test("the demo guide shows in demo mode and fills from data", async () => {
    await open(api({ runs: [run({ status: "ranked" })] }));
    expect(
      await screen.findByRole("checkbox", { name: /Run this week's 5K/, checked: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole("checkbox", { name: /skips ahead 140 m/, checked: false }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole("checkbox", { name: /Finish the 100 mile challenge/, checked: false }),
    ).toBeOnTheScreen();
  });

  test("the demo guide is hidden outside demo mode", async () => {
    mockDemo = false;
    await open();
    await screen.findByText("62.4");
    expect(screen.queryByText("What you can try")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  test("Start a walk routes to the tracker", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Start a walk" }));
    expect(await screen.findByText("Track page")).toBeOnTheScreen();
  });

  test("Add a walk by hand routes to the manual form", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Add a walk by hand" }));
    expect(await screen.findByText("New walk page")).toBeOnTheScreen();
  });
  test("a stale stored active dog falls back to the first dog and is repaired in storage", async () => {
    await AsyncStorage.setItem("activeDog", JSON.stringify("gone-dog"));
    await open(api(), "gone-dog");
    expect(await screen.findByRole("button", { name: /Biscuit.*Switch dog/ })).toBeOnTheScreen();
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem("activeDog")) ?? "null")).toBe(biscuit.id),
    );
  });
});

describe("RaceCard", () => {
  const renderCard = (dog: typeof biscuit) =>
    renderScreen(
      { ...routes, "(tabs)/home": () => <RaceCard race={openRace} dog={dog} onAction={() => {}} /> },
      { initialUrl: "/home", api: fakeApi({}), session: live },
    );

  test("shows the division line", async () => {
    await renderCard(biscuit);
    expect(await screen.findByText("Medium division")).toBeOnTheScreen();
  });

  test("a senior dog also names the senior board", async () => {
    await renderCard(pretzel);
    expect(await screen.findByText("Small division, and the senior board")).toBeOnTheScreen();
  });
});
