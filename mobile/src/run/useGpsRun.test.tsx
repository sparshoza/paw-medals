import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { createApi } from "../api/client";
import { reanchor, trackDistanceM, type GeoPoint } from "../domain/geo";
import { fakeApi, problemResponse, type FakeCall } from "../../test/fakeApi";
import type { Fix } from "./gps";
import { watchFixes } from "./location";
import { loadRun, type RunState } from "./runStore";
import { useGpsRun } from "./useGpsRun";

jest.mock("./location", () => ({
  requestLocation: jest.fn().mockResolvedValue("granted"),
  watchFixes: jest.fn(),
}));

const START = Date.parse("2026-11-28T14:00:00Z");
const POINTS = "/api/v1/runs/r1/points";
// A real-world place far from the demo origin, so re-anchoring is visible.
const RAW = { lat: 40.7, lon: -74.0 };

const baseState: RunState = {
  raceSlug: "dog-5k-2026-11-27",
  dogId: "d1",
  startedAt: "2026-11-28T14:00:00+00:00",
  mode: "gps",
  trackId: null,
  sentCount: 0,
  points: [],
  queued: [],
  acceptedTotal: 0,
  startSelfieDone: true,
};

let onFix: ((f: Fix) => void) | null = null;
const unwatch = jest.fn();

/** A fix `s` seconds after the start, moving about 1.1 m east per second. */
const fix = (s: number, accuracy: number | null = 5): Fix => ({
  t: START + s * 1000,
  lat: RAW.lat,
  lon: RAW.lon + s * 0.0000133,
  accuracy,
});
const asPoint = (f: Fix): GeoPoint => ({ t: new Date(f.t).toISOString(), lat: f.lat, lon: f.lon });

type Handler = (points: GeoPoint[], n: number) => unknown;

function server(handler: Handler = (pts) => ({ accepted: pts.length })) {
  let n = 0;
  const fake = fakeApi({
    "POST /api/v1/runs/:id/points": ({ body }) => {
      n += 1;
      return handler((body as { points: GeoPoint[] }).points, n);
    },
  });
  const api = createApi({
    baseUrl: "http://api.test",
    getToken: () => "tok",
    onSessionEnded: () => {},
    fetch: fake.fetch,
  });
  const posts = () => fake.calls.filter((c: FakeCall) => c.path === POINTS);
  const sent = (i: number) => (posts()[i]!.body as { points: GeoPoint[] }).points;
  const allSent = () => posts().flatMap((c) => (c.body as { points: GeoPoint[] }).points);
  return { api, posts, sent, allSent };
}

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function send(f: Fix) {
  await act(async () => {
    onFix!(f);
    await jest.advanceTimersByTimeAsync(0);
  });
}

async function start(
  api: ReturnType<typeof server>["api"],
  state: RunState = baseState,
  demoMode = false,
  monotonic?: () => number,
) {
  const hook = await renderHook(() =>
    useGpsRun({ runId: "r1", state, api, demoMode, ...(monotonic ? { monotonic } : {}) }),
  );
  await advance(0);
  return hook;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: START, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  await AsyncStorage.clear();
  onFix = null;
  unwatch.mockClear();
  (watchFixes as jest.Mock).mockImplementation(async (cb: (f: Fix) => void) => {
    onFix = cb;
    return unwatch;
  });
});
afterEach(() => jest.useRealTimers());

describe("useGpsRun", () => {
  test("one fix a second for 90 s keeps one every 3 s and sends each on the 30 s timer", async () => {
    const s = server();
    const { result } = await start(s.api);
    for (let i = 0; i < 90; i++) {
      await send(fix(i));
      await advance(1000);
    }
    expect(result.current.kept).toHaveLength(30);
    result.current.kept.slice(1).forEach((p, i) => {
      expect(Date.parse(p.t) - Date.parse(result.current.kept[i]!.t)).toBe(3000);
    });
    expect(s.posts()).toHaveLength(3);
    expect(s.allSent()).toEqual(result.current.kept);
    expect(result.current.distanceM).toBeCloseTo(trackDistanceM(result.current.kept), 6);
    expect(result.current.acceptedTotal).toBe(30);
    expect(result.current.elapsedS).toBe(90);
    expect(result.current.status).toBe("tracking");
  });

  test("posts as soon as 20 points are buffered", async () => {
    const s = server();
    await start(s.api);
    for (let i = 0; i < 19; i++) await send(fix(i * 3));
    expect(s.posts()).toHaveLength(0);
    await send(fix(57));
    expect(s.posts()).toHaveLength(1);
    expect(s.sent(0)).toHaveLength(20);
  });

  test("drops inaccurate fixes and fixes before the start", async () => {
    const s = server();
    const { result } = await start(s.api);
    await send(fix(-1));
    await send(fix(0, 60));
    await send(fix(3));
    expect(result.current.kept).toEqual([asPoint(fix(3))]);
  });

  test("in demo mode the first posted point is at the fixture origin and the track stays continuous across batches (F4)", async () => {
    const s = server();
    const { result } = await start(s.api, baseState, true);
    const raw: Fix[] = [];
    for (let i = 0; i < 40; i++) {
      raw.push(fix(i * 3));
      await send(fix(i * 3));
    }
    expect(s.posts()).toHaveLength(2);
    expect(s.sent(0)[0]).toEqual({ t: asPoint(raw[0]!).t, lat: 51.5, lon: -0.12 });
    expect(s.allSent()).toEqual(reanchor(raw.map(asPoint), RAW));
    // On the phone the drawing and distance stay on the raw coordinates.
    expect(result.current.kept[0]).toEqual(asPoint(raw[0]!));
    expect((await loadRun("r1"))?.anchor).toEqual({ lat: RAW.lat, lon: RAW.lon });
  });

  test("with demo mode off the raw fix is sent", async () => {
    const s = server();
    await start(s.api);
    await send(fix(0));
    await advance(30000);
    expect(s.sent(0)[0]).toEqual(asPoint(fix(0)));
  });

  test("a restored run sends its 5 queued points first, anchored to the stored first fix (Review Focus 3)", async () => {
    const sentRaw = [0, 3, 6, 9, 12].map((s) => asPoint(fix(s)));
    const queued = [15, 18, 21, 24, 27].map((s) => asPoint(fix(s)));
    const restored: RunState = {
      ...baseState,
      points: [...sentRaw, ...queued],
      queued,
      sentCount: 5,
      acceptedTotal: 5,
      anchor: { lat: sentRaw[0]!.lat, lon: sentRaw[0]!.lon },
    };
    jest.setSystemTime(START + 28000);
    const s = server();
    const { result } = await start(s.api, restored, true);
    expect(s.posts()).toHaveLength(1);
    expect(s.sent(0)).toEqual(reanchor(queued, RAW));
    // Same as if it had been one continuous run.
    expect(s.sent(0)).toEqual(reanchor([...sentRaw, ...queued], RAW).slice(5));
    expect(result.current.kept).toHaveLength(10);
    expect(result.current.acceptedTotal).toBe(10);
    expect(result.current.queued).toBe(0);
    expect((await loadRun("r1"))?.queued).toEqual([]);
  });

  test("a restored run keeps its stored anchor even when it is not the first kept point", async () => {
    // The anchor was set from an early fix that was later dropped as before the start.
    const storedAnchor = { lat: RAW.lat - 0.001, lon: RAW.lon + 0.002 };
    const pts = [0, 3, 6].map((s) => asPoint(fix(s)));
    jest.setSystemTime(START + 7000);
    const s = server();
    await start(s.api, { ...baseState, points: pts, queued: pts, anchor: storedAnchor }, true);
    expect(s.sent(0)).toEqual(reanchor(pts, storedAnchor));
    expect(s.sent(0)).not.toEqual(reanchor(pts, RAW));
  });

  test("a restored run without a stored anchor anchors to its first kept point", async () => {
    const pts = [0, 3, 6].map((s) => asPoint(fix(s)));
    jest.setSystemTime(START + 7000);
    const s = server();
    await start(s.api, { ...baseState, points: pts, queued: pts.slice(1), sentCount: 1 }, true);
    expect(s.sent(0)).toEqual(reanchor(pts, RAW).slice(1));
  });

  test("422 out-of-window with early points queued drops them and resends once", async () => {
    const early = [-6, -3].map((s) => asPoint(fix(s)));
    const late = [0, 3, 6].map((s) => asPoint(fix(s)));
    jest.setSystemTime(START + 7000);
    const s = server((pts) =>
      pts.some((p) => Date.parse(p.t) < START)
        ? problemResponse(422, "out-of-window")
        : { accepted: pts.length },
    );
    const { result } = await start(s.api, { ...baseState, points: [...early, ...late], queued: [...early, ...late] });
    expect(s.posts()).toHaveLength(2);
    expect(s.sent(1)).toEqual(late);
    expect(result.current.kept).toEqual(late);
    expect(result.current.distanceM).toBeCloseTo(trackDistanceM(late), 6);
    expect(result.current.status).toBe("tracking");
    expect(result.current.acceptedTotal).toBe(3);
  });

  test("a second 422 out-of-window right after dropping the early points sets windowOver", async () => {
    const pts = [-3, 0, 3].map((s) => asPoint(fix(s)));
    jest.setSystemTime(START + 4000);
    const s = server(() => problemResponse(422, "out-of-window"));
    const { result } = await start(s.api, { ...baseState, points: pts, queued: pts });
    await advance(60000);
    expect(s.posts()).toHaveLength(2);
    expect(result.current.status).toBe("windowOver");
    expect(unwatch).toHaveBeenCalled();
  });

  test("30 s with no fix posts a heartbeat point at the last position", async () => {
    const s = server();
    await start(s.api);
    await send(fix(0));
    await advance(29000);
    expect(s.posts()).toHaveLength(0);
    await advance(1000);
    expect(s.posts()).toHaveLength(1);
    expect(s.sent(0)).toEqual([asPoint(fix(0)), { ...asPoint(fix(0)), t: new Date(START + 30000).toISOString() }]);
  });

  test("heartbeats stop 2 minutes after the last real fix", async () => {
    const s = server();
    await start(s.api);
    await send(fix(0));
    await advance(200000);
    const ts = s.allSent().map((p) => Date.parse(p.t) - START);
    expect(ts).toEqual([0, 30000, 60000, 90000, 120000]);
  });

  test("a heartbeat follows the fix clock, not a skewed wall clock", async () => {
    const s = server();
    await start(s.api);
    // The device wall clock is an hour ahead of the GPS fix clock.
    jest.setSystemTime(START + 3600 * 1000);
    await send(fix(0));
    await advance(30000);
    expect(s.allSent().map((p) => p.t)).toEqual([
      asPoint(fix(0)).t,
      new Date(START + 30000).toISOString(),
    ]);
  });

  test("heartbeats run on the injected monotonic clock", async () => {
    let mono = 0;
    const s = server();
    await start(s.api, baseState, false, () => mono);
    await send(fix(0));
    // Timers run but the monotonic clock stands still: no heartbeat, no 30 s flush.
    await advance(60000);
    expect(s.posts()).toHaveLength(0);
    mono = 30000;
    await advance(1000);
    expect(s.allSent().map((p) => Date.parse(p.t) - START)).toEqual([0, 30000]);
  });

  test("a restored stale run sends no heartbeat until a real fix arrives", async () => {
    const pts = [0, 3, 6].map((s) => asPoint(fix(s)));
    jest.setSystemTime(START + 10 * 60 * 1000);
    const s = server();
    const { result } = await start(s.api, { ...baseState, points: pts, queued: [], sentCount: 3, acceptedTotal: 3 });
    await advance(60000);
    expect(s.posts()).toHaveLength(0);
    expect(result.current.kept).toHaveLength(3);
    await send(fix(600));
    await advance(30000);
    expect(s.allSent().map((p) => Date.parse(p.t) - START)).toEqual([600000, 630000]);
  });

  test("a real fix soon after a heartbeat is still kept", async () => {
    const s = server();
    const { result } = await start(s.api);
    await send(fix(0));
    await advance(30000);
    expect(result.current.kept).toHaveLength(2);
    await advance(1000);
    await send(fix(31));
    expect(result.current.kept).toHaveLength(3);
    expect(result.current.kept[2]).toEqual(asPoint(fix(31)));
  });

  test("elapsed time runs on the fix clock plus monotonic time", async () => {
    const s = server();
    const { result } = await start(s.api);
    jest.setSystemTime(START + 3600 * 1000);
    await send(fix(0));
    await advance(3000);
    await send(fix(3));
    await advance(2000);
    expect(result.current.elapsedS).toBe(5);
  });

  test("the kept array is the same object while nothing new is kept", async () => {
    const s = server();
    const { result } = await start(s.api);
    await send(fix(0));
    const before = result.current.kept;
    await advance(2000);
    expect(result.current.kept).toBe(before);
  });

  test("storage writes for new fixes are at most every 10 s, and stop writes at once", async () => {
    const s = server();
    const { result } = await start(s.api);
    await send(fix(0));
    expect((await loadRun("r1"))?.points).toHaveLength(1);
    await advance(3000);
    await send(fix(3));
    expect((await loadRun("r1"))?.points).toHaveLength(1);
    await advance(7000);
    expect((await loadRun("r1"))?.points).toHaveLength(2);
    await advance(1000);
    await send(fix(11));
    await act(async () => {
      await result.current.stop();
    });
    expect((await loadRun("r1"))?.points).toHaveLength(3);
    expect((await loadRun("r1"))?.queued).toEqual([]);
  });

  test("saves merge with the stored run instead of overwriting other fields", async () => {
    const s = server();
    await start(s.api, { ...baseState, startSelfieDone: false });
    // Another screen updates the stored run while tracking (for example the selfie flag).
    await act(async () => {
      await AsyncStorage.setItem("run:r1", JSON.stringify({ ...baseState, startSelfieDone: true }));
    });
    await send(fix(0));
    expect((await loadRun("r1"))?.startSelfieDone).toBe(true);
    expect((await loadRun("r1"))?.points).toHaveLength(1);
  });

  test("20 s with no fix sets signalLost and a fix clears it", async () => {
    const s = server();
    const { result } = await start(s.api);
    await send(fix(0));
    await advance(19000);
    expect(result.current.signalLost).toBe(false);
    await advance(1000);
    expect(result.current.signalLost).toBe(true);
    await send(fix(20));
    expect(result.current.signalLost).toBe(false);
  });

  test("a network failure keeps points queued and retries with backoff", async () => {
    const s = server((pts, n) => {
      if (n <= 2) throw new Error("offline");
      return { accepted: pts.length };
    });
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    expect(s.posts()).toHaveLength(1);
    expect(result.current.queued).toBe(20);
    expect(result.current.retrying).toBe(true);
    expect((await loadRun("r1"))?.queued).toHaveLength(20);
    await advance(2000);
    expect(s.posts()).toHaveLength(2);
    await advance(3999);
    expect(s.posts()).toHaveLength(2);
    await advance(1);
    expect(s.posts()).toHaveLength(3);
    expect(result.current.queued).toBe(0);
    expect(result.current.retrying).toBe(false);
    expect(result.current.acceptedTotal).toBe(20);
  });

  test("acceptedTotal counts distinct sent points, not the server's accepted (F11)", async () => {
    const s = server((pts, n) => (n === 1 ? problemResponse(503, "unavailable") : { accepted: 0 }));
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    await advance(2000);
    expect(s.posts()).toHaveLength(2);
    expect(result.current.acceptedTotal).toBe(20);
    expect((await loadRun("r1"))?.acceptedTotal).toBe(20);
  });

  test("429 sandbox-limit sets limit, stops sending and keeps the points stored (Review Focus 2)", async () => {
    const s = server(() => problemResponse(429, "sandbox-limit"));
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    expect(result.current.status).toBe("limit");
    expect(result.current.message).toBe("This demo session has used all its changes.");
    await advance(60000);
    expect(s.posts()).toHaveLength(1);
    expect((await loadRun("r1"))?.queued).toHaveLength(20);
    expect(result.current.queued).toBe(20);
  });

  test("401 sets ended and writes nothing more", async () => {
    const s = server(() => problemResponse(401, "session-expired"));
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    expect(result.current.status).toBe("ended");
    await act(async () => {
      await AsyncStorage.clear();
    });
    await advance(60000);
    expect(await loadRun("r1")).toBeNull();
    expect(unwatch).toHaveBeenCalled();
  });

  test("409 run-closed sets closed", async () => {
    const s = server(() => problemResponse(409, "run-closed"));
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    expect(result.current.status).toBe("closed");
  });

  test("422 too-many-points stops sending with a message (F10)", async () => {
    const s = server(() => problemResponse(422, "too-many-points"));
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    await advance(60000);
    expect(s.posts()).toHaveLength(1);
    expect(result.current.status).toBe("full");
    expect(result.current.message).toBe(
      "This run has sent all the GPS points the server accepts. Finish the run to save it.",
    );
  });

  test("stop halts tracking and flushes what is buffered", async () => {
    const s = server();
    const { result } = await start(s.api);
    for (let i = 0; i < 5; i++) await send(fix(i * 3));
    expect(s.posts()).toHaveLength(0);
    await act(async () => {
      await result.current.stop();
    });
    expect(unwatch).toHaveBeenCalled();
    expect(s.posts()).toHaveLength(1);
    expect(s.sent(0)).toHaveLength(5);
    expect(result.current.status).toBe("stopped");
    expect(result.current.queued).toBe(0);
  });

  test("stop during backoff resolves stopped once the retry gets through", async () => {
    const s = server((pts, n) => (n === 1 ? problemResponse(503, "unavailable") : { accepted: pts.length }));
    const { result } = await start(s.api);
    for (let i = 0; i < 20; i++) await send(fix(i * 3));
    expect(s.posts()).toHaveLength(1);
    let stopped = false;
    await act(async () => {
      void result.current.stop().then(() => {
        stopped = true;
      });
    });
    expect(unwatch).toHaveBeenCalled();
    expect(stopped).toBe(false);
    await advance(2000);
    expect(s.posts()).toHaveLength(2);
    expect(stopped).toBe(true);
    expect(result.current.status).toBe("stopped");
    expect(result.current.queued).toBe(0);
  });

  test("each kept fix is stored so it survives a restart", async () => {
    const s = server();
    await start(s.api);
    await send(fix(0));
    await send(fix(3));
    await advance(10000);
    const saved = await loadRun("r1");
    expect(saved?.points).toEqual([asPoint(fix(0)), asPoint(fix(3))]);
    expect(saved?.queued).toEqual([asPoint(fix(0)), asPoint(fix(3))]);
    expect(saved?.startSelfieDone).toBe(true);
  });
});
