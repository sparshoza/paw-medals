import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Linking, Text } from "react-native";
import Enter from "../../app/races/[slug]/enter";
import type { components } from "../../src/api/schema";
import { isWeb } from "../../src/platform";
import { requestCamera } from "../../src/run/camera";
import { requestLocation } from "../../src/run/location";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, openRace, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: jest.fn() }));
// The web shell chrome is not under test here (its banner trips expo-router's Slot style check in jest).
jest.mock("../../src/ui/DemoBanner", () => ({ DemoBanner: () => null }));
jest.mock("../../src/run/location", () => ({
  ...jest.requireActual("../../src/run/location"),
  requestLocation: jest.fn(),
}));
jest.mock("../../src/run/camera", () => ({
  ...jest.requireActual("../../src/run/camera"),
  requestCamera: jest.fn(),
}));

type Run = components["schemas"]["RunSummary"];
type DogOut = components["schemas"]["DogOut"];

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "races/[slug]/enter": Enter,
  "races/[slug]/index": () => <Text>Race detail page</Text>,
  "runs/[runId]/selfie": () => <Text>Selfie page</Text>,
  "runs/[runId]/live": () => <Text>Live page</Text>,
  "runs/[runId]/result": () => <Text>Result page</Text>,
  index: () => <Text>Landing</Text>,
};

const RUN_ID = "55555555-5555-4555-8555-555555555555";
const STARTED = "2026-11-28T14:00:00Z";

const moose: DogOut = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Moose",
  breed: "Great Dane",
  weight_lb: 130,
  birthdate: "2021-08-19",
  division: "giant",
  senior: false,
};

const run = (over: Partial<Run> = {}): Run => ({
  id: RUN_ID,
  race_slug: openRace.slug,
  race_title: openRace.title,
  dog_id: biscuit.id,
  status: "open",
  started_at: STARTED,
  finished_at: null,
  distance_m: null,
  elapsed_s: null,
  ...over,
});

type Opts = {
  dogs?: DogOut[];
  runs?: Run[] | (() => Run[]);
  post?: () => unknown;
  };

function api(o: Opts = {}) {
  return fakeApi({
    "GET /api/v1/dogs": () => o.dogs ?? [biscuit, pretzel],
    "GET /api/v1/runs": () => (typeof o.runs === "function" ? o.runs() : (o.runs ?? [])),
    "POST /api/v1/races/:slug/runs": o.post ?? (() => run()),
  });
}

/** Holds every request whose "METHOD path" matches until `release()`, to test taps while pending. */
function held(fake: ReturnType<typeof api>, match: RegExp) {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const inner = fake.fetch;
  const fetchHeld = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    if (match.test(`${req.method} ${new URL(req.url).pathname}`)) await gate;
    return inner(input, init);
  }) as typeof fetch;
  return { api: { ...fake, fetch: fetchHeld }, release };
}

async function open(fake = api()) {
  await renderScreen(routes, {
    initialUrl: `/races/${openRace.slug}/enter`,
    api: fake,
    session: live,
    activeDogId: biscuit.id,
  });
  await screen.findByRole("radio", { name: /Biscuit/ });
  return fake;
}

const startButton = () => screen.getByRole("button", { name: "Start the run" });
const posts = (fake: ReturnType<typeof api>) =>
  fake.calls.filter((c) => c.method === "POST" && c.path.endsWith("/runs"));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(isWeb).mockReturnValue(true);
  jest.mocked(requestLocation).mockResolvedValue("granted");
  jest.mocked(requestCamera).mockResolvedValue("granted");
});

describe("Enter the race", () => {
  test("a dog that already ran is disabled and the promise line is shown", async () => {
    await open(api({ runs: [run({ status: "ranked" })] }));
    expect(await screen.findByText("One run per dog per race. Once you start, it counts.")).toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: /Biscuit.*Already ran this race/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Pretzel/ })).toBeEnabled();
  });

  test("web lists the honest track first and the rule breakers under their heading", async () => {
    await open();
    expect(await screen.findByRole("radio", { name: /An honest 5K/ })).toBeOnTheScreen();
    expect(screen.getByText("Or try to break the rules")).toBeOnTheScreen();
    for (const title of [
      "Skip ahead 140 m in four seconds",
      "Ride a bike",
      "Phone off for 90 seconds",
      "Stop at 3 km",
      "Only a point every 40 seconds",
    ]) {
      expect(screen.getByRole("radio", { name: new RegExp(title) })).toBeOnTheScreen();
    }
    expect(screen.getByRole("radio", { name: /An honest 5K/ })).toBeChecked();
    expect(screen.queryByText("Before you start")).toBeNull();
  });

  test("choosing the teleport track stores it and goes to the start selfie", async () => {
    const fake = await open();
    await fireEvent.press(await screen.findByRole("radio", { name: /Skip ahead 140 m/ }));
    await fireEvent.press(startButton());
    expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
    expect(posts(fake)[0]?.body).toEqual({ dog_id: biscuit.id });
    const stored = JSON.parse((await AsyncStorage.getItem(`run:${RUN_ID}`)) ?? "null");
    expect(stored).toMatchObject({
      raceSlug: openRace.slug,
      dogId: biscuit.id,
      startedAt: STARTED,
      mode: "replay",
      trackId: "teleport",
      sentCount: 0,
      startSelfieDone: false,
    });
  });

  test("when every dog has run, one tap adds Pretzel, selects it and stays", async () => {
    let dogs = [biscuit];
    const fake = fakeApi({
      "GET /api/v1/dogs": () => dogs,
      "GET /api/v1/runs": () => [run({ status: "ranked" })],
      "POST /api/v1/dogs": ({ body }) => {
        expect(body).toEqual({ name: "Pretzel", breed: "Dachshund", weight_lb: 20, birthdate: "2017-05-02" });
        dogs = [biscuit, pretzel];
        return pretzel;
      },
    });
    await open(fake);
    expect(await screen.findByText("Biscuit has run this one. Add a demo dog to go again.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: /Pretzel/ })).toBeChecked());
    expect(screen.getByText("Enter the race")).toBeOnTheScreen();
    expect(screen.queryByText("Selfie page")).toBeNull();
    expect(startButton()).toBeEnabled();
  });

  test("a lost reply to the demo dog POST selects the dog that was created, no second POST", async () => {
    let dogs = [biscuit];
    const fake = fakeApi({
      "GET /api/v1/dogs": () => dogs,
      "GET /api/v1/runs": () => [run({ status: "ranked" })],
      "POST /api/v1/dogs": () => {
        dogs = [biscuit, pretzel];
        throw new Error("connection lost");
      },
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Add Pretzel" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: /Pretzel/ })).toBeChecked());
    expect(fake.calls.filter((c) => c.method === "POST" && c.path === "/api/v1/dogs")).toHaveLength(1);
  });

  test("a failed demo dog POST with no dog created shows the error", async () => {
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/runs": () => [run({ status: "ranked" })],
      "POST /api/v1/dogs": () => {
        throw new Error("connection lost");
      },
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Add Pretzel" }));
    expect(
      await screen.findByText("Could not reach the server. Check the connection and try again."),
    ).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Add Pretzel" })).toBeEnabled();
  });

  test("a double tap on the demo dog button while pending sends one POST", async () => {
    let dogs = [biscuit];
    const gated = held(
      fakeApi({
        "GET /api/v1/dogs": () => dogs,
        "GET /api/v1/runs": () => [run({ status: "ranked" })],
        "POST /api/v1/dogs": () => {
          dogs = [biscuit, pretzel];
          return pretzel;
        },
      }),
      /^POST \/api\/v1\/dogs$/,
    );
    const fake = await open(gated.api);
    const button = await screen.findByRole("button", { name: "Add Pretzel" });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await act(async () => gated.release());
    await waitFor(() => expect(screen.getByRole("radio", { name: /Pretzel/ })).toBeChecked());
    expect(fake.calls.filter((c) => c.method === "POST" && c.path === "/api/v1/dogs")).toHaveLength(1);
  });

  test("with no dogs the screen says so and offers Pretzel", async () => {
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [],
      "GET /api/v1/runs": () => [],
    });
    await renderScreen(routes, {
      initialUrl: `/races/${openRace.slug}/enter`,
      api: fake,
      session: live,
    });
    expect(await screen.findByText("You have no dogs yet. Add a demo dog to enter.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Add Pretzel" })).toBeOnTheScreen();
    expect(startButton()).toBeDisabled();
  });

  test("when every demo preset is used the card does not promise another demo dog", async () => {
    const pip: DogOut = { ...moose, id: "77777777-7777-4777-8777-777777777777", name: "Pip" };
    const dogs = [biscuit, pretzel, moose, pip];
    await open(
      api({
        dogs,
        runs: dogs.map((d, i) =>
          run({ id: `8888888${i}-8888-4888-8888-888888888888`, dog_id: d.id, status: "ranked" }),
        ),
      }),
    );
    expect(await screen.findByText("Biscuit has run this one.")).toBeOnTheScreen();
    expect(screen.queryByText(/Add a demo dog/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Add / })).toBeNull();
  });

  test("a dog with an open run reads in progress and offers to pick it up", async () => {
    await open(api({ runs: [run()] }));
    expect(await screen.findByRole("radio", { name: /Biscuit.*Has a run in progress/ })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "Pick up Biscuit's run" }));
    expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
  });

  test("with Pretzel present the demo dog button adds Moose", async () => {
    let dogs = [biscuit, pretzel];
    const fake = fakeApi({
      "GET /api/v1/dogs": () => dogs,
      "GET /api/v1/runs": () => [
        run({ status: "ranked" }),
        run({ id: "66666666-6666-4666-8666-666666666666", dog_id: pretzel.id, status: "flagged" }),
      ],
      "POST /api/v1/dogs": ({ body }) => {
        expect(body).toEqual({ name: "Moose", breed: "Great Dane", weight_lb: 130, birthdate: "2021-08-19" });
        dogs = [...dogs, moose];
        return moose;
      },
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Add Moose" }));
    await waitFor(() => expect(screen.getByRole("radio", { name: /Moose/ })).toBeChecked());
  });

  describe("recovery after a lost response", () => {
    test("a network error then an open run for the dog resumes it", async () => {
      let listed: Run[] = [];
      const fake = await open(
        api({
          runs: () => listed,
          post: () => {
            listed = [run()];
            throw new Error("connection lost");
          },
        }),
      );
      await fireEvent.press(startButton());
      expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
      expect(posts(fake)).toHaveLength(1);
      const stored = JSON.parse((await AsyncStorage.getItem(`run:${RUN_ID}`)) ?? "null");
      expect(stored).toMatchObject({ dogId: biscuit.id, startedAt: STARTED, trackId: "good_5k" });
    });

    test("an already-entered answer then an open run resumes it and keeps stored progress", async () => {
      await AsyncStorage.setItem(
        `run:${RUN_ID}`,
        JSON.stringify({
          raceSlug: openRace.slug,
          dogId: biscuit.id,
          startedAt: STARTED,
          mode: "replay",
          trackId: "good_5k",
          sentCount: 100,
          points: [],
          queued: [],
          acceptedTotal: 100,
          startSelfieDone: true,
        }),
      );
      let listed: Run[] = [];
      await open(
        api({
          runs: () => listed,
          post: () => {
            listed = [run()];
            return problemResponse(409, "already-entered");
          },
        }),
      );
      await fireEvent.press(startButton());
      expect(await screen.findByText("Live page")).toBeOnTheScreen();
    });

    test("a ranked run for the dog says so and refreshes the dog list", async () => {
      let listed: Run[] = [];
      let dogReads = 0;
      const fake = fakeApi({
        "GET /api/v1/dogs": () => {
          dogReads += 1;
          return [biscuit, pretzel];
        },
        "GET /api/v1/runs": () => listed,
        "POST /api/v1/races/:slug/runs": () => {
          listed = [run({ status: "ranked" })];
          return problemResponse(409, "already-entered");
        },
      });
      await open(fake);
      await fireEvent.press(startButton());
      expect(await screen.findByText("That dog has already run this race.")).toBeOnTheScreen();
      expect(screen.queryByText("Selfie page")).toBeNull();
      await waitFor(() => expect(dogReads).toBeGreaterThan(1));
      expect(screen.getByRole("radio", { name: /Biscuit.*Already ran this race/ })).toBeDisabled();
    });

    test("a flagged run after a network error says the dog already ran", async () => {
      let listed: Run[] = [];
      await open(
        api({
          runs: () => listed,
          post: () => {
            listed = [run({ status: "flagged" })];
            throw new Error("connection lost");
          },
        }),
      );
      await fireEvent.press(startButton());
      expect(await screen.findByText("That dog has already run this race.")).toBeOnTheScreen();
    });

    test("a network error with no run listed says the server could not be reached", async () => {
      await open(
        api({
          post: () => {
            throw new Error("connection lost");
          },
        }),
      );
      await fireEvent.press(startButton());
      expect(
        await screen.findByText("Could not reach the server. Check the connection and try again."),
      ).toBeOnTheScreen();
      expect(startButton()).toBeEnabled();
    });

    test("a double tap while the POST is pending sends one POST", async () => {
      const gated = held(api(), /^POST .*\/runs$/);
      const fake = await open(gated.api);
      const button = startButton();
      await fireEvent.press(button);
      await fireEvent.press(button);
      await act(async () => gated.release());
      expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
      expect(posts(fake)).toHaveLength(1);
    });

    test("a failed save on this device says so, and the retry resumes the open run", async () => {
      let listed: Run[] = [];
      const fake = await open(
        api({
          runs: () => listed,
          post: () => {
            if (listed.length > 0) return problemResponse(409, "already-entered");
            listed = [run()];
            return run();
          },
        }),
      );
      const setItem = AsyncStorage.setItem as jest.Mock;
      const original = setItem.getMockImplementation();
      setItem.mockImplementation((key: string, value: string) =>
        key.startsWith("run:") ? Promise.reject(new Error("disk full")) : original?.(key, value),
      );
      await fireEvent.press(startButton());
      expect(
        await screen.findByText("Run started but could not be saved on this device. Try again."),
      ).toBeOnTheScreen();
      expect(screen.queryByText("Selfie page")).toBeNull();
      setItem.mockImplementation(original);
      await fireEvent.press(startButton());
      expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
      expect(posts(fake)).toHaveLength(2);
    });
  });

  test("window-closed shows the closing message with a results link", async () => {
    await open(api({ post: () => problemResponse(409, "window-closed") }));
    await fireEvent.press(startButton());
    expect(await screen.findByText("This race closed while you were getting ready.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "See the results" }));
    expect(await screen.findByText("Race detail page")).toBeOnTheScreen();
  });

  describe("native", () => {
    beforeEach(() => {
      jest.mocked(isWeb).mockReturnValue(false);
    });

    test("location and camera rows show their states and hide the track list", async () => {
      await open();
      expect(await screen.findByLabelText("Location: Allowed")).toBeOnTheScreen();
      expect(screen.getByLabelText("Camera: Allowed")).toBeOnTheScreen();
      expect(screen.queryByText("Track to replay")).toBeNull();
      await waitFor(() => expect(startButton()).toBeEnabled());
      await fireEvent.press(startButton());
      expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
      const stored = JSON.parse((await AsyncStorage.getItem(`run:${RUN_ID}`)) ?? "null");
      expect(stored).toMatchObject({ mode: "gps", trackId: null });
    });

    test("a denied permission disables the start with a reason and offers settings", async () => {
      jest.mocked(requestLocation).mockResolvedValue("denied");
      const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
      const fake = await open();
      expect(await screen.findByLabelText("Location: Not allowed")).toBeOnTheScreen();
      expect(screen.getByLabelText("Camera: Allowed")).toBeOnTheScreen();
      expect(startButton()).toBeDisabled();
      expect(screen.getByText("Location is off. Allow it in settings to track the run.")).toBeOnTheScreen();
      await fireEvent.press(screen.getByRole("button", { name: "Open settings" }));
      expect(openSettings).toHaveBeenCalledTimes(1);
      expect(posts(fake)).toHaveLength(0);
    });

    test("a denied camera blocks the start too", async () => {
      jest.mocked(requestCamera).mockResolvedValue("denied");
      await open();
      expect(await screen.findByLabelText("Camera: Not allowed")).toBeOnTheScreen();
      expect(startButton()).toBeDisabled();
      expect(screen.getByText(/The camera is off/)).toBeOnTheScreen();
    });

    test("the dev toggle switches to replay with the track list and drops the location row", async () => {
      jest.mocked(requestLocation).mockResolvedValue("denied");
      await open();
      await screen.findByLabelText("Location: Not allowed");
      await fireEvent(screen.getByRole("switch", { name: "Replay a recorded track" }), "valueChange", true);
      expect(await screen.findByRole("radio", { name: /An honest 5K/ })).toBeOnTheScreen();
      expect(screen.queryByLabelText(/^Location:/)).toBeNull();
      await waitFor(() => expect(startButton()).toBeEnabled());
      await fireEvent.press(startButton());
      expect(await screen.findByText("Selfie page")).toBeOnTheScreen();
      const stored = JSON.parse((await AsyncStorage.getItem(`run:${RUN_ID}`)) ?? "null");
      expect(stored).toMatchObject({ mode: "replay", trackId: "good_5k" });
    });

    test("the dev toggle is absent outside development", async () => {
      const dev = (globalThis as { __DEV__?: boolean }).__DEV__;
      (globalThis as { __DEV__?: boolean }).__DEV__ = false;
      try {
        await open();
        await screen.findByLabelText("Camera: Allowed");
        expect(screen.queryByRole("switch")).toBeNull();
      } finally {
        (globalThis as { __DEV__?: boolean }).__DEV__ = dev;
      }
    });
  });
});
