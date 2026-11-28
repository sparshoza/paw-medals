import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useLocalSearchParams } from "expo-router";
import { Dimensions, StyleSheet, Text } from "react-native";
import LiveRun from "../../app/runs/[runId]/live";
import { config } from "../../src/config";
import { FINISH_GATE_M } from "../../src/run/gps";
import { isWeb } from "../../src/platform";
import { announce } from "../../src/ui/a11y";
import { fakeApi } from "../fakeApi";
import { biscuit, openRace, session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: jest.fn() }));
jest.mock("../../src/ui/a11y", () => ({ announce: jest.fn() }));

/** The run hooks are replaced by a store the test drives; the engines have their own tests. */
type Listener = () => void;
function makeStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next: Partial<T>) {
      value = { ...value, ...next };
      listeners.forEach((l) => l());
    },
    reset(v: T) {
      value = v;
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

/* eslint-disable @typescript-eslint/no-require-imports */
const mockReplay = jest.fn();
const mockGps = jest.fn();
const mockStop = jest.fn();
const mockSkip = jest.fn();
let mockReplayStore: ReturnType<typeof makeStore<Record<string, unknown>>>;
let mockGpsStore: ReturnType<typeof makeStore<Record<string, unknown>>>;

jest.mock("../../src/run/useReplayRun", () => ({
  useReplayRun: (opts: unknown) => {
    const React = require("react") as typeof import("react");
    mockReplay(opts);
    const v = React.useSyncExternalStore(mockReplayStore.subscribe, mockReplayStore.get);
    return { ...v, skipToFinish: mockSkip };
  },
}));
jest.mock("../../src/run/useGpsRun", () => ({
  useGpsRun: (opts: unknown) => {
    const React = require("react") as typeof import("react");
    mockGps(opts);
    const v = React.useSyncExternalStore(mockGpsStore.subscribe, mockGpsStore.get);
    return { ...v, stop: mockStop };
  },
}));
/* eslint-enable @typescript-eslint/no-require-imports */

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const RUN = "55555555-5555-4555-8555-555555555555";
const summary = {
  id: RUN,
  race_slug: openRace.slug,
  race_title: openRace.title,
  dog_id: biscuit.id,
  status: "open",
  started_at: "2026-11-28T14:00:00Z",
  finished_at: null,
  distance_m: null,
  elapsed_s: null,
};

function Selfie() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return <Text>{`Selfie page ${kind}`}</Text>;
}

const routes = {
  "runs/[runId]/live": LiveRun,
  "runs/[runId]/selfie": Selfie,
  "runs/[runId]/result": () => <Text>Result page</Text>,
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
};

const api = (runStatus = "open") =>
  fakeApi({
    "GET /api/v1/runs": () => [{ ...summary, status: runStatus }],
    "GET /api/v1/dogs": () => [biscuit],
  });

const baseState = {
  raceSlug: openRace.slug,
  dogId: biscuit.id,
  startedAt: summary.started_at,
  mode: "replay",
  trackId: "good_5k",
  sentCount: 0,
  points: [],
  queued: [],
  acceptedTotal: 0,
  startSelfieDone: true,
};

const POINTS = Array.from({ length: 5 }, (_, i) => ({
  t: `2026-11-28T14:00:0${i}Z`,
  lat: 40.7 + i * 0.0001,
  lon: -74,
}));

const replayDefaults = {
  drawn: POINTS,
  acceptedTotal: 100,
  trackElapsedS: 600,
  distanceM: 1200,
  status: "sending",
  message: null,
  retrying: false,
  pendingCount: 0,
};
const gpsDefaults = {
  kept: POINTS,
  acceptedTotal: 20,
  queued: 0,
  elapsedS: 300,
  distanceM: 900,
  signalLost: false,
  retrying: false,
  status: "tracking",
  message: null,
};

async function open(mode: "replay" | "gps", client = api()) {
  await AsyncStorage.setItem(`run:${RUN}`, JSON.stringify({ ...baseState, mode, trackId: mode === "gps" ? null : "good_5k" }));
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/live`, api: client, session: live });
}

beforeEach(async () => {
  (isWeb as jest.Mock).mockReturnValue(true);
  jest.clearAllMocks();
  mockStop.mockReset();
  mockReplayStore = makeStore(replayDefaults);
  mockGpsStore = makeStore(gpsDefaults);
  await AsyncStorage.clear();
});

const REPLAY_NOTE = "Replaying a recorded synthetic walk about 80 times faster than real time.";

/** The window size the screen reads through useWindowDimensions. */
function windowOf(width: number, height: number) {
  return jest.spyOn(Dimensions, "get").mockReturnValue({ width, height, scale: 1, fontScale: 1 });
}

describe("fits a short window", () => {
  afterEach(() => jest.restoreAllMocks());

  test("under 740 px tall the route drawing gives up 40 px of its floor", async () => {
    windowOf(320, 700);
    await open("replay");
    await screen.findByText(REPLAY_NOTE);
    expect(StyleSheet.flatten(screen.getByTestId("route-trace").props.style).minHeight).toBe(120);
  });

  test("a 844 px tall window keeps the 160 px floor", async () => {
    windowOf(390, 844);
    await open("replay");
    await screen.findByText(REPLAY_NOTE);
    expect(StyleSheet.flatten(screen.getByTestId("route-trace").props.style).minHeight).toBe(160);
  });
});

describe("replay", () => {
  test("shows the header, the replay note, the clock and no End early", async () => {
    await open("replay");
    expect(await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3")).toBeTruthy();
    // One heading: the dog and race line is the h1, no generic "Live run" label above it.
    expect(screen.getByRole("header", { name: "Biscuit, Dog 5K, Nov 27 to Dec 3" }).props["aria-level"]).toBe(1);
    expect(screen.queryByRole("header", { name: "Live run" })).toBeNull();
    expect(screen.getByText(REPLAY_NOTE)).toBeTruthy();
    // The distance is printed once, by the kilometre strip.
    expect(screen.queryByText(/km of 5 km/)).toBeNull();
    expect(screen.getByText(/of 5 km$/)).toBeTruthy();
    expect(screen.getByText("10:00")).toBeTruthy();
    expect(screen.getByText("100 points accepted by the server")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End early" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Take the finish selfie" })).toBeNull();
    expect(screen.getByRole("button", { name: "Skip to the finish" })).toBeTruthy();
  });

  test("keeps a phone awake during a replay too", async () => {
    (isWeb as jest.Mock).mockReturnValue(false);
    await open("replay");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    expect(activateKeepAwakeAsync).toHaveBeenCalled();
  });

  test("the clock is not a live region", async () => {
    await open("replay");
    const clock = await screen.findByTestId("live-clock");
    expect(clock.props.accessibilityLiveRegion).toBeUndefined();
    expect(clock.props["aria-live"]).toBeUndefined();
  });

  test("skip hands over to the engine; the finish selfie waits for the last batch", async () => {
    await open("replay");
    await fireEvent.press(await screen.findByRole("button", { name: "Skip to the finish" }));
    expect(mockSkip).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Take the finish selfie" })).toBeNull();
    await act(async () => mockReplayStore.set({ acceptedTotal: 507, trackElapsedS: 2024, distanceM: 5010, status: "done" }));
    expect(screen.getByText("507 points accepted by the server")).toBeTruthy();
    expect(screen.getByText("33:44")).toBeTruthy();
    const go = screen.getByRole("button", { name: "Take the finish selfie" });
    expect(screen.queryByRole("button", { name: "Skip to the finish" })).toBeNull();
    await fireEvent.press(go);
    await fireEvent.press(go);
    expect(await screen.findByText("Selfie page finish")).toBeTruthy();
  });

  test("a short track also ends with the finish selfie, whatever the distance", async () => {
    await open("replay");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockReplayStore.set({ distanceM: 2300, status: "done" }));
    expect(screen.getByRole("button", { name: "Take the finish selfie" })).toBeTruthy();
  });

  test("saving N points shows only while a batch is retrying", async () => {
    await open("replay");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    expect(screen.queryByText(/Saving/)).toBeNull();
    await act(async () => mockReplayStore.set({ retrying: true, pendingCount: 50 }));
    expect(screen.getByText("Saving 50 points on this phone until the signal is back")).toBeTruthy();
    await act(async () => mockReplayStore.set({ retrying: false, pendingCount: 0 }));
    expect(screen.queryByText(/Saving/)).toBeNull();
  });

  test("a full run offers the finish selfie with the server's reason", async () => {
    await open("replay");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () =>
      mockReplayStore.set({ status: "full", message: "This run has sent all the GPS points the server accepts. Finish the run to save it." }),
    );
    expect(screen.getByText(/sent all the GPS points/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take the finish selfie" })).toBeTruthy();
  });

  test("an error stop says what to do next", async () => {
    await open("replay");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockReplayStore.set({ status: "error", message: "Something went wrong on our side. Try again." }));
    expect(screen.getByText(/Pause and leave, then open the run again to retry/)).toBeTruthy();
  });

  test("an ended session offers a fresh demo", async () => {
    await open("replay");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockReplayStore.set({ status: "ended", message: "Your demo session ended. Start a fresh one." }));
    expect(screen.getByText("Your demo session ended. Start a fresh one.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a fresh demo" })).toBeTruthy();
  });
});

describe("gps", () => {
  test.each([true, false])("the engine gets the build's demo mode (%s)", async (demoMode) => {
    const before = config.demoMode;
    config.demoMode = demoMode;
    try {
      await open("gps");
      await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
      expect(mockGps).toHaveBeenCalledWith(expect.objectContaining({ runId: RUN, demoMode }));
    } finally {
      config.demoMode = before;
    }
  });

  test("shows the keep-open line once, only End early before 5030 m, and its confirm copy", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    expect(
      screen.getAllByText("Keep Paw Medals open during the run. If the phone sleeps for over a minute, the run is held for review."),
    ).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Take the finish selfie" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "End early" }));
    expect(await screen.findByText("Ending before 5 km means the run is held as too short. End anyway?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "End anyway" }));
    expect(await screen.findByText("Selfie page finish")).toBeTruthy();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  test("Keep going closes the confirm and the run carries on", async () => {
    await open("gps");
    await fireEvent.press(await screen.findByRole("button", { name: "End early" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Keep going" }));
    await waitFor(() => expect(screen.queryByText(/End anyway\?/)).toBeNull());
    expect(mockStop).not.toHaveBeenCalled();
  });

  test("at 5030 m the finish selfie appears, stops the engine once and routes on", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ distanceM: FINISH_GATE_M }));
    expect(screen.queryByRole("button", { name: "End early" })).toBeNull();
    const go = screen.getByRole("button", { name: "Take the finish selfie" });
    await fireEvent.press(go);
    await fireEvent.press(go);
    expect(await screen.findByText("Selfie page finish")).toBeTruthy();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  test("finishing offline waits at most 10 s for the last points, then goes on", async () => {
    jest.useFakeTimers({ advanceTimers: true });
    try {
      mockStop.mockReturnValue(new Promise(() => {}));
      await open("gps");
      await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
      await act(async () => mockGpsStore.set({ distanceM: FINISH_GATE_M }));
      await fireEvent.press(screen.getByRole("button", { name: "Take the finish selfie" }));
      expect(screen.getByText("Finishing. Waiting for signal to send the last points.")).toBeTruthy();
      expect(screen.queryByText("Selfie page finish")).toBeNull();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10000);
      });
      expect(await screen.findByText("Selfie page finish")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  test("leaving while the finish waits: a late stop does not pull the visitor to the finish selfie", async () => {
    let release: () => void = () => {};
    mockStop.mockReturnValue(new Promise<void>((r) => (release = r)));
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ distanceM: FINISH_GATE_M }));
    await fireEvent.press(screen.getByRole("button", { name: "Take the finish selfie" }));
    await fireEvent.press(screen.getByRole("button", { name: "Pause and leave" }));
    expect(await screen.findByText("Race page")).toBeTruthy();
    await act(async () => release());
    expect(screen.queryByText("Selfie page finish")).toBeNull();
    expect(screen.getByText("Race page")).toBeTruthy();
  });

  test("leaving while the finish waits: the 10 s wait is cleared with the screen", async () => {
    jest.useFakeTimers({ advanceTimers: true });
    try {
      mockStop.mockReturnValue(new Promise(() => {}));
      await open("gps");
      await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
      await act(async () => mockGpsStore.set({ distanceM: FINISH_GATE_M }));
      await fireEvent.press(screen.getByRole("button", { name: "Take the finish selfie" }));
      await fireEvent.press(screen.getByRole("button", { name: "Pause and leave" }));
      expect(await screen.findByText("Race page")).toBeTruthy();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10000);
      });
      expect(screen.queryByText("Selfie page finish")).toBeNull();
      expect(screen.getByText("Race page")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  test("keeps the screen awake while mounted and releases it on leaving", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    expect(activateKeepAwakeAsync).toHaveBeenCalled();
    expect(deactivateKeepAwake).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Pause and leave" }));
    expect(await screen.findByText("Race page")).toBeTruthy();
    expect(deactivateKeepAwake).toHaveBeenCalled();
  });

  test("a lost signal says so", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ signalLost: true }));
    expect(screen.getByText("Looking for GPS. A gap longer than a minute holds the run for review.")).toBeTruthy();
  });

  test("queued points alone do not say saving; a retry does", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ queued: 40 }));
    expect(screen.queryByText(/Saving/)).toBeNull();
    await act(async () => mockGpsStore.set({ retrying: true }));
    expect(screen.getByText("Saving 40 points on this phone until the signal is back")).toBeTruthy();
  });

  test("when the race week is over the run can still be finished", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ status: "windowOver" }));
    expect(screen.getByText(/The race week ended before this run finished/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "End early" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Take the finish selfie" }));
    expect(await screen.findByText("Selfie page finish")).toBeTruthy();
  });

  test("the sandbox limit shows its card and a way to start again", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ status: "limit", message: "This demo session has used all its changes." }));
    expect(screen.getByText("This demo session has used all its changes.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a fresh demo" })).toBeTruthy();
  });

  test("a closed run goes to the result", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    await act(async () => mockGpsStore.set({ status: "closed" }));
    expect(await screen.findByText("Result page")).toBeTruthy();
  });
});

describe("announcements", () => {
  test("each whole kilometre is announced once", async () => {
    await open("gps");
    await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3");
    expect(announce).not.toHaveBeenCalled();
    await act(async () => mockGpsStore.set({ distanceM: 1004 }));
    await act(async () => mockGpsStore.set({ distanceM: 1500 }));
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenLastCalledWith("1 kilometre done");
    await act(async () => mockGpsStore.set({ distanceM: 2100 }));
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith("2 kilometres done");
  });
});

describe("routing and missing state", () => {
  test("a finished run goes to the result", async () => {
    await open("replay", api("ranked"));
    expect(await screen.findByText("Result page")).toBeTruthy();
  });

  test("Pause and leave goes to the race and keeps the stored state", async () => {
    await open("gps");
    await fireEvent.press(await screen.findByRole("button", { name: "Pause and leave" }));
    expect(await screen.findByText("Race page")).toBeTruthy();
    expect(await AsyncStorage.getItem(`run:${RUN}`)).not.toBeNull();
  });

  test("on the web, missing state offers the honest replay from point 0", async () => {
    await renderScreen(routes, { initialUrl: `/runs/${RUN}/live`, api: api(), session: live });
    expect(await screen.findByText("This run was started in another tab.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Replay the honest track" }));
    expect(await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3")).toBeTruthy();
    expect(mockReplay).toHaveBeenCalledWith(
      expect.objectContaining({ state: expect.objectContaining({ mode: "replay", trackId: "good_5k", sentCount: 0 }) }),
    );
    const saved = JSON.parse((await AsyncStorage.getItem(`run:${RUN}`)) ?? "{}");
    expect(saved.startSelfieDone).toBe(true);
    expect(saved.raceSlug).toBe(openRace.slug);
  });

  test("on the web, a run missing from the list does not mention the device", async () => {
    await renderScreen(routes, {
      initialUrl: `/runs/${RUN}/live`,
      api: fakeApi({ "GET /api/v1/runs": () => [], "GET /api/v1/dogs": () => [biscuit] }),
      session: live,
    });
    expect(await screen.findByText(/could not be found in this browser/)).toBeTruthy();
  });

  test("the header waits for the dogs so the name never flashes in", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const inner = fakeApi({
      "GET /api/v1/runs": () => [summary],
      "GET /api/v1/dogs": () => [biscuit],
    });
    const slow = {
      calls: inner.calls,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input instanceof Request ? input.url : input).endsWith("/dogs")) await gate;
        return inner.fetch(input, init);
      }) as typeof fetch,
    };
    await open("replay", slow);
    await screen.findByText(REPLAY_NOTE);
    expect(screen.queryByText(/Dog 5K, Nov 27 to Dec 3/)).toBeNull();
    release();
    expect(await screen.findByText("Biscuit, Dog 5K, Nov 27 to Dec 3")).toBeTruthy();
  });

  test("on a phone, missing state points back to the race instead of dead-ending", async () => {
    (isWeb as jest.Mock).mockReturnValue(false);
    await renderScreen(routes, { initialUrl: `/runs/${RUN}/live`, api: api(), session: live });
    expect(await screen.findByText(/no saved track on this device/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause and leave" })).toBeTruthy();
  });
});
