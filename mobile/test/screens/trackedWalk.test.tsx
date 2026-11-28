import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Text } from "react-native";
import TrackedWalk from "../../app/walks/track";
import { durationText, localToday, metresToMilesText } from "../../src/domain/units";
import { trackDistanceM } from "../../src/domain/geo";
import { isWeb } from "../../src/platform";
import { requestLocation, watchFixes } from "../../src/run/location";
import { TRACKS } from "../../src/run/tracks";
import type { Fix } from "../../src/run/gps";
import { fakeApi } from "../fakeApi";
import { biscuit, personaEnrollment, session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: jest.fn() }));
jest.mock("../../src/ui/a11y", () => ({ announce: jest.fn() }));
jest.mock("../../src/run/location", () => ({
  requestLocation: jest.fn(),
  watchFixes: jest.fn(),
}));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "walks/track": TrackedWalk,
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  "walks/new": () => <Text>Hand entry page</Text>,
  "enrollments/[enrollmentId]/finish": () => <Text>Finish selfie page</Text>,
  index: () => <Text>Landing</Text>,
};

function api() {
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/enrollments": () => [personaEnrollment],
    "POST /api/v1/walks": ({ body }) => ({ credited_m: (body as { distance_m: number }).distance_m, flagged: false }),
  });
}

const posts = (c: ReturnType<typeof api>) => c.calls.filter((x) => x.method === "POST" && x.path === "/api/v1/walks");

let emit: (f: Fix) => void;
const stop = jest.fn();

/** Fixes along a line due north covering `metres` in total, 3.5 s apart, starting now. */
function fixesTotalling(metres: number, count: number): Fix[] {
  const degPerM = 1 / 111195;
  const t0 = Date.now() + 1000;
  return Array.from({ length: count }, (_, i) => ({
    t: t0 + i * 3500,
    lat: 51.5 + ((metres * i) / (count - 1)) * degPerM,
    lon: -0.12,
    accuracy: 5,
  }));
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (requestLocation as jest.Mock).mockResolvedValue("granted");
  (watchFixes as jest.Mock).mockImplementation(async (cb: (f: Fix) => void) => {
    emit = cb;
    return stop;
  });
});

afterEach(() => {
  jest.useRealTimers();
});

async function openWeb(client = api()) {
  await renderScreen(routes, { initialUrl: "/walks/track", session: live, api: client, activeDogId: biscuit.id });
  await screen.findByText(/^Replaying a recorded synthetic walk\./);
  return client;
}

describe("tracked walk on web", () => {
  beforeEach(() => {
    (isWeb as jest.Mock).mockReturnValue(true);
  });

  test("replays a recorded synthetic walk, then posts the rounded distance as tracked", async () => {
    jest.useFakeTimers();
    const c = await openWeb();
    // The walk's one primary action is there from the start, disabled with its reason.
    expect(screen.getByRole("button", { name: "Finish the walk" })).toBeDisabled();
    expect(screen.getByText("Finishes when the replay ends")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Walking Biscuit" }).props["aria-level"]).toBe(1);
    expect(screen.queryByRole("header", { name: "Tracked walk" })).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(9000);
    });
    const expected = Math.round(trackDistanceM(TRACKS.good_5k.points.slice(0, 150)));
    await fireEvent.press(await screen.findByRole("button", { name: "Finish the walk" }));
    expect(await screen.findByText(/Counted/)).toBeTruthy();
    expect(posts(c)).toHaveLength(1);
    expect(posts(c)[0]?.body).toEqual({
      dog_id: biscuit.id,
      distance_m: expected,
      walked_on: localToday(new Date()),
      source: "tracked",
    });
    expect(requestLocation).not.toHaveBeenCalled();
    expect(watchFixes).not.toHaveBeenCalled();
  });

  test("the end screen shows the active challenge's stamp card with the miles still to go", async () => {
    jest.useFakeTimers();
    let posted = 0;
    const c = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/enrollments": () => [
        { ...personaEnrollment, progress_m: personaEnrollment.progress_m + posted },
        { ...personaEnrollment, id: "44444444-4444-4444-8444-444444444444", title: "50 Mile Challenge", progress_m: 80467, goal_m: 80467, finished_at: "2026-11-20T10:00:00Z" },
      ],
      "POST /api/v1/walks": ({ body }) => {
        posted = (body as { distance_m: number }).distance_m;
        return { credited_m: posted, flagged: false };
      },
    });
    await openWeb(c);
    await act(async () => {
      jest.advanceTimersByTime(9000);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Finish the walk" }));
    await screen.findByText(/Counted/);
    const left = personaEnrollment.goal_m - personaEnrollment.progress_m - posted;
    // The refreshed enrollment, not the one loaded before the walk.
    expect(await screen.findByText(`Biscuit has ${metresToMilesText(left)} miles to go`)).toBeTruthy();
    expect(screen.getByText("100 Mile Challenge")).toBeTruthy();
    expect(screen.queryByText("50 Mile Challenge")).toBeNull();
  });

  test("a walk that reaches the goal offers the finish selfie and the button opens it", async () => {
    jest.useFakeTimers();
    let posted = 0;
    const c = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/enrollments": () => [
        { ...personaEnrollment, progress_m: posted > 0 ? personaEnrollment.goal_m : personaEnrollment.goal_m - 100 },
      ],
      "POST /api/v1/walks": ({ body }) => {
        posted = (body as { distance_m: number }).distance_m;
        return { credited_m: posted, flagged: false };
      },
    });
    await openWeb(c);
    await act(async () => {
      jest.advanceTimersByTime(9000);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Finish the walk" }));
    await screen.findByText(/Counted/);
    expect(await screen.findByText("Biscuit did it. One photo to finish.")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Take the finish selfie" }));
    expect(await screen.findByText("Finish selfie page")).toBeTruthy();
  });

  test("with no challenge running the end screen has no stamp card", async () => {
    jest.useFakeTimers();
    const c = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/enrollments": () => [],
      "POST /api/v1/walks": ({ body }) => ({ credited_m: (body as { distance_m: number }).distance_m, flagged: false }),
    });
    await openWeb(c);
    await act(async () => {
      jest.advanceTimersByTime(9000);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Finish the walk" }));
    await screen.findByText(/Counted/);
    expect(screen.queryByText(/miles to go/)).toBeNull();
  });

  test("the clock shows the recorded walk's own time and the drawing is labelled in miles", async () => {
    jest.useFakeTimers();
    await openWeb();
    await act(async () => {
      jest.advanceTimersByTime(9000);
    });
    const pts = TRACKS.good_5k.points.slice(0, 150);
    const trackS = (Date.parse(pts[pts.length - 1]!.t) - Date.parse(pts[0]!.t)) / 1000;
    // Wall-clock seconds next to the track distance would read as an impossible pace.
    expect(screen.getByTestId("walk-clock")).toHaveTextContent(durationText(trackS));
    const miles = metresToMilesText(trackDistanceM(pts));
    expect(screen.getByLabelText(`Route so far, ${miles} miles`)).toBeTruthy();
    expect(screen.queryByLabelText(/kilometres/)).toBeNull();
  });

  test("says a browser does not track real walks and offers the hand entry", async () => {
    await openWeb();
    expect(screen.getByText(/browser cannot track a real walk/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Add a walk by hand" }));
    expect(await screen.findByText("Hand entry page")).toBeTruthy();
  });

  test("a double tap on finish posts once", async () => {
    jest.useFakeTimers();
    const c = await openWeb();
    await act(async () => {
      jest.advanceTimersByTime(9000);
    });
    const button = await screen.findByRole("button", { name: "Finish the walk" });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await screen.findByText(/Counted/);
    expect(posts(c)).toHaveLength(1);
  });
});

describe("tracked walk on a phone", () => {
  beforeEach(() => {
    (isWeb as jest.Mock).mockReturnValue(false);
  });

  async function openAndWalk(fixes: Fix[], client = api()) {
    await renderScreen(routes, { initialUrl: "/walks/track", session: live, api: client, activeDogId: biscuit.id });
    await screen.findByText(/Keep Paw Medals open during the walk/);
    await act(async () => {
      await Promise.resolve();
    });
    for (const f of fixes) {
      await act(async () => emit(f));
    }
    return client;
  }

  test("keeps the phone awake and watches for fixes once", async () => {
    await openAndWalk(fixesTotalling(10, 2));
    expect(activateKeepAwakeAsync).toHaveBeenCalled();
    expect(watchFixes).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Replaying a recorded synthetic walk/)).toBeNull();
  });

  test("under 50 m offers Discard and posts nothing", async () => {
    const c = await openAndWalk(fixesTotalling(30, 4));
    expect(screen.queryByRole("button", { name: "Finish the walk" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Discard" }));
    expect(await screen.findByText("Home page")).toBeTruthy();
    expect(posts(c)).toHaveLength(0);
    expect(stop).toHaveBeenCalled();
    expect(deactivateKeepAwake).toHaveBeenCalled();
  });

  test("1.2 km posts the measured distance as tracked", async () => {
    const c = await openAndWalk(fixesTotalling(1200, 8));
    await fireEvent.press(screen.getByRole("button", { name: "Finish the walk" }));
    expect(await screen.findByText(/Counted/)).toBeTruthy();
    expect(posts(c)).toHaveLength(1);
    const body = posts(c)[0]?.body as { distance_m: number; source: string };
    expect(body.source).toBe("tracked");
    expect(body.distance_m).toBeGreaterThan(1190);
    expect(body.distance_m).toBeLessThan(1210);
    expect(Number.isInteger(body.distance_m)).toBe(true);
    expect(stop).toHaveBeenCalled();
  });

  test("fixes that are too inaccurate are not counted", async () => {
    await openAndWalk(fixesTotalling(1200, 8).map((f) => ({ ...f, accuracy: 120 })));
    expect(screen.queryByRole("button", { name: "Finish the walk" })).toBeNull();
    expect(screen.getByRole("button", { name: "Discard" })).toBeTruthy();
  });

  test("a denied permission says so and offers the hand entry", async () => {
    (requestLocation as jest.Mock).mockResolvedValue("denied");
    await renderScreen(routes, { initialUrl: "/walks/track", session: live, api: api(), activeDogId: biscuit.id });
    expect(await screen.findByText(/Location is off for Paw Medals/)).toBeTruthy();
    expect(watchFixes).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add a walk by hand" })).toBeTruthy();
  });
});
