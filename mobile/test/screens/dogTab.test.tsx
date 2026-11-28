import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import Dog from "../../app/(tabs)/dog";
import type { components } from "../../src/api/schema";
import { fakeApi } from "../fakeApi";
import { biscuit, openRace, personaEnrollment, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";

type Run = components["schemas"]["RunSummary"];

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": Dog,
  index: () => <Text>Landing</Text>,
  "dogs/new": () => <Text>New dog page</Text>,
  "dogs/[dogId]/edit": () => <Text>Edit dog page</Text>,
  about: () => <Text>About page</Text>,
  desk: () => <Text>Desk page</Text>,
  "enrollments/[enrollmentId]/reward": () => <Text>Reward page</Text>,
  "runs/[runId]/result": () => <Text>Result page</Text>,
};

const rankedRun: Run = {
  id: "66666666-6666-4666-8666-666666666666",
  race_slug: openRace.slug,
  race_title: "Dog 5K Nov 27 to Dec 3",
  dog_id: pretzel.id,
  status: "ranked",
  started_at: "2026-11-28T14:00:00Z",
  finished_at: "2026-11-28T14:30:00Z",
  distance_m: 5030,
  elapsed_s: 1800,
};

function api(over: { runs?: Run[]; enrollments?: unknown[]; badges?: string[] } = {}) {
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit, pretzel],
    "GET /api/v1/runs": () => over.runs ?? [],
    "GET /api/v1/enrollments": () => over.enrollments ?? [],
    "GET /api/v1/races/:slug/leaderboard": () => ({
      entries: [
        {
          rank: 1,
          run_id: "99999999-9999-4999-8999-999999999999",
          mine: false,
          dog_name: "Other",
          breed: "Beagle",
          elapsed_s: 1500,
          badges: [],
        },
        {
          rank: 2,
          run_id: rankedRun.id,
          mine: true,
          dog_name: "Pretzel",
          breed: "Dachshund",
          elapsed_s: 1800,
          badges: over.badges ?? ["podium-small-2", "best-in-breed"],
        },
      ],
    }),
  });
}

async function open(fake = api()) {
  return renderScreen(routes, { initialUrl: "/dog", api: fake, session: live, activeDogId: biscuit.id });
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Dog tab", () => {
  test("a profile card per dog with breed, weight, age, division and the Senior tag", async () => {
    await open();
    expect(await screen.findByText("Biscuit")).toBeOnTheScreen();
    expect(screen.getByText("Pretzel")).toBeOnTheScreen();
    expect(screen.getByText("Mixed breed")).toBeOnTheScreen();
    expect(screen.getByText("Dachshund")).toBeOnTheScreen();
    expect(screen.getByText("30 lb")).toBeOnTheScreen();
    expect(screen.getByText("Medium division")).toBeOnTheScreen();
    expect(screen.getByText("Small division")).toBeOnTheScreen();
    expect(screen.getAllByText("Senior")).toHaveLength(1);
    expect(screen.getByText("Active dog")).toBeOnTheScreen();
  });

  test("badges come from one overall leaderboard request per race, matched by run id", async () => {
    const fake = api({ runs: [rankedRun] });
    await open(fake);
    expect(
      await screen.findByText("2nd place, small division, Dog 5K Nov 27 to Dec 3"),
    ).toBeOnTheScreen();
    expect(screen.getByText("Best in breed: Dachshund")).toBeOnTheScreen();
    expect(fake.calls.filter((c) => c.path.endsWith("/leaderboard"))).toHaveLength(1);
    // A podium place is its drawn podium badge and best in breed its rosette.
    expect(screen.getAllByTestId(/^badge-podium-[123]$/, { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.getAllByTestId("badge-best-in-breed", { includeHiddenElements: true })).toHaveLength(1);
  });

  test("a best in breed badge in two races names the race on each line", async () => {
    const second: Run = { ...rankedRun, id: "77777777-7777-4777-8777-777777777771", race_slug: "dog-5k-2026-11-20", race_title: "Dog 5K Nov 20" };
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit, pretzel],
      "GET /api/v1/runs": () => [rankedRun, second],
      "GET /api/v1/enrollments": () => [],
      "GET /api/v1/races/:slug/leaderboard": ({ params }) => ({
        entries: [
          {
            rank: 1,
            run_id: params.slug === second.race_slug ? second.id : rankedRun.id,
            mine: true,
            dog_name: "Pretzel",
            breed: "Dachshund",
            elapsed_s: 1800,
            badges: ["best-in-breed"],
          },
        ],
      }),
    });
    await open(fake);
    expect(await screen.findByText("Best in breed: Dachshund, Dog 5K Nov 27 to Dec 3")).toBeOnTheScreen();
    expect(screen.getByText("Best in breed: Dachshund, Dog 5K Nov 20")).toBeOnTheScreen();
  });

  test("no badges shows the open-week line", async () => {
    await open();
    expect((await screen.findAllByText("No badges yet. The race week is open.")).length).toBeGreaterThan(0);
  });

  test("Finished links to the reward box of a finished enrollment", async () => {
    await open(api({ enrollments: [{ ...personaEnrollment, finished_at: "2026-11-20T10:00:00Z" }] }));
    await fireEvent.press(await screen.findByRole("link", { name: "100 Mile Challenge" }));
    expect(await screen.findByText("Reward page")).toBeOnTheScreen();
  });

  test("a ranked run in the Finished list opens its result", async () => {
    await open(api({ runs: [rankedRun] }));
    await fireEvent.press(await screen.findByRole("link", { name: "Dog 5K Nov 27 to Dec 3" }));
    expect(await screen.findByText("Result page")).toBeOnTheScreen();
  });

  test("Edit opens that dog's form", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Biscuit" }));
    expect(await screen.findByText("Edit dog page")).toBeOnTheScreen();
  });

  test("Add another dog opens the new dog form", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Add another dog" }));
    expect(await screen.findByText("New dog page")).toBeOnTheScreen();
  });

  test("Review desk opens the desk", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "Review desk" }));
    expect(await screen.findByText("Desk page")).toBeOnTheScreen();
  });

  test("About this demo opens the about screen", async () => {
    await open();
    await fireEvent.press(await screen.findByRole("button", { name: "About this demo" }));
    expect(await screen.findByText("About page")).toBeOnTheScreen();
  });
});
