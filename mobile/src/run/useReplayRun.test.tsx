import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";
import { createApi } from "../api/client";
import type { GeoPoint } from "../domain/geo";
import { fakeApi, problemResponse, type FakeCall } from "../../test/fakeApi";
import { rebase, replayBase } from "./replay";
import { loadRun, type RunState } from "./runStore";
import { TRACKS } from "./tracks";
import { useReplayRun } from "./useReplayRun";

const STARTED = "2026-11-28T14:00:00.123456+00:00";
const NOW = Date.parse("2026-11-28T14:00:05Z");
const REBASED = rebase(TRACKS.good_5k.points, replayBase(STARTED));
const POINTS = "/api/v1/runs/r1/points";

const baseState: RunState = {
  raceSlug: "dog-5k-2026-11-27",
  dogId: "d1",
  startedAt: STARTED,
  mode: "replay",
  trackId: "good_5k",
  sentCount: 0,
  points: [],
  queued: [],
  acceptedTotal: 0,
  startSelfieDone: true,
};

type Handler = (points: GeoPoint[], n: number) => unknown;

/** A fake points endpoint. The handler sees the posted points and the 1-based call number. */
function server(handler: Handler = (pts) => ({ accepted: pts.length })) {
  let n = 0;
  const times: number[] = [];
  const fake = fakeApi({
    "POST /api/v1/runs/:id/points": ({ body }) => {
      n += 1;
      times.push(Date.now());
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
  return { api, posts, sent, times, fetch: fake.fetch };
}

async function advance(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function start(api: ReturnType<typeof server>["api"], state: RunState = baseState) {
  return renderHook(() => useReplayRun({ runId: "r1", state, api }));
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  await AsyncStorage.clear();
});
afterEach(() => jest.useRealTimers());

describe("useReplayRun", () => {
  test("the honest track goes in 11 requests 2500 ms apart and ends done at 507 and 33:44", async () => {
    const s = server();
    const { result } = await start(s.api);
    await advance(40000);
    expect(s.posts()).toHaveLength(11);
    for (let i = 1; i < s.times.length; i++) expect(s.times[i]! - s.times[i - 1]!).toBe(2500);
    expect(s.posts().flatMap((c) => (c.body as { points: GeoPoint[] }).points)).toEqual(REBASED);
    expect(s.sent(10)).toHaveLength(7);
    expect(result.current.status).toBe("done");
    expect(result.current.acceptedTotal).toBe(507);
    expect(result.current.trackElapsedS).toBe(2024);
    expect(result.current.drawn).toHaveLength(507);
    expect(Math.round(result.current.distanceM)).toBeGreaterThan(5000);
  });

  test("never sends a timestamp before started_at or after window end plus 2 h", async () => {
    const s = server();
    await start(s.api);
    await advance(40000);
    const ts = s.posts().flatMap((c) => (c.body as { points: GeoPoint[] }).points.map((p) => Date.parse(p.t)));
    expect(Math.min(...ts)).toBeGreaterThan(Date.parse(STARTED));
    expect(Math.max(...ts)).toBeLessThan(Date.parse("2026-12-04T07:00:00Z"));
  });

  test("the drawing advances through a batch at an even rate, on track time", async () => {
    const s = server();
    const { result } = await start(s.api);
    await advance(0);
    expect(s.posts()).toHaveLength(1);
    const seen: number[] = [];
    for (let i = 0; i < 10; i++) {
      await advance(250);
      seen.push(result.current.drawn.length);
    }
    expect(seen).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    expect(result.current.trackElapsedS).toBe(49 * 4);
    expect(result.current.status).toBe("sending");
  });

  test("skipToFinish after the first batch sends the remaining 457 in one request", async () => {
    const s = server();
    const { result } = await start(s.api);
    await advance(0);
    expect(s.posts()).toHaveLength(1);
    await act(async () => result.current.skipToFinish());
    await advance(3000);
    expect(s.posts()).toHaveLength(2);
    expect(s.sent(1)).toHaveLength(457);
    expect(s.sent(1)[0]).toEqual(REBASED[50]);
    expect(result.current.status).toBe("done");
    expect(result.current.acceptedTotal).toBe(507);
    expect(result.current.trackElapsedS).toBe(2024);
  });

  test("skipToFinish during backoff sends the rest in one request when the retry fires", async () => {
    const s = server((pts, n) => (n === 2 ? problemResponse(503, "unavailable") : { accepted: pts.length }));
    const { result } = await start(s.api);
    await advance(2500);
    expect(s.posts()).toHaveLength(2);
    await act(async () => result.current.skipToFinish());
    await advance(1999);
    expect(s.posts()).toHaveLength(2);
    await advance(1);
    expect(s.posts()).toHaveLength(3);
    expect(s.sent(2)).toHaveLength(457);
    expect(s.sent(2)[0]).toEqual(REBASED[50]);
    await advance(3000);
    expect(result.current.status).toBe("done");
  });

  test("skipToFinish while a batch is in flight sends the rest straight after it", async () => {
    const s = server();
    let release: () => void = () => {};
    let held = false;
    // Hold the second request open until the test lets it through.
    const api = createApi({
      baseUrl: "http://api.test",
      getToken: () => "tok",
      onSessionEnded: () => {},
      fetch: async (input, init) => {
        if (s.posts().length === 1 && !held) {
          held = true;
          await new Promise<void>((r) => {
            release = r;
          });
        }
        return s.fetch(input, init);
      },
    });
    const { result } = await start(api);
    await advance(2500);
    expect(held).toBe(true);
    expect(s.posts()).toHaveLength(1);
    await act(async () => result.current.skipToFinish());
    await act(async () => {
      release();
      await jest.advanceTimersByTimeAsync(0);
    });
    await advance(0);
    expect(s.posts()).toHaveLength(3);
    expect(s.sent(1)).toHaveLength(50);
    expect(s.sent(2)).toHaveLength(407);
    expect(s.sent(2)[0]).toEqual(REBASED[100]);
    await advance(3000);
    expect(result.current.status).toBe("done");
  });

  test("resumes from the stored sentCount with the same timestamps (Review Focus 3)", async () => {
    const s = server();
    const { result } = await start(s.api, { ...baseState, sentCount: 200, acceptedTotal: 200 });
    expect(result.current.drawn).toHaveLength(200);
    await advance(0);
    expect(s.sent(0)[0]).toEqual(REBASED[200]);
    await advance(40000);
    expect(s.posts()).toHaveLength(7);
    expect(s.posts().flatMap((c) => (c.body as { points: GeoPoint[] }).points)).toEqual(REBASED.slice(200));
    expect(result.current.acceptedTotal).toBe(507);
  });

  test("a network failure on batch 3 retries after 2000 ms and finishes", async () => {
    const s = server((pts, n) => {
      if (n === 3) throw new Error("offline");
      return { accepted: pts.length };
    });
    const { result } = await start(s.api);
    await advance(5000);
    expect(s.posts()).toHaveLength(3);
    expect(result.current.retrying).toBe(true);
    expect(result.current.pendingCount).toBe(50);
    await advance(1999);
    expect(s.posts()).toHaveLength(3);
    await advance(1);
    expect(s.posts()).toHaveLength(4);
    expect(s.sent(3)).toEqual(s.sent(2));
    expect(result.current.retrying).toBe(false);
    await advance(40000);
    expect(result.current.status).toBe("done");
    expect(result.current.acceptedTotal).toBe(507);
  });

  test("a lost response then a retry answered with accepted 0 still ends at 507 (F11)", async () => {
    const s = server((pts, n) => {
      if (n === 3) return problemResponse(503, "unavailable");
      // The server had stored batch 3 before the reply was lost, so the resend adds nothing.
      if (n === 4) return { accepted: 0 };
      return { accepted: pts.length };
    });
    const { result } = await start(s.api);
    await advance(60000);
    expect(result.current.status).toBe("done");
    expect(result.current.acceptedTotal).toBe(507);
    expect((await loadRun("r1"))?.acceptedTotal).toBe(507);
  });

  test("409 run-closed sets closed and stops", async () => {
    const s = server(() => problemResponse(409, "run-closed"));
    const { result } = await start(s.api);
    await advance(60000);
    expect(s.posts()).toHaveLength(1);
    expect(result.current.status).toBe("closed");
  });

  test("429 sandbox-limit sets limit and makes no request in the next 60 s (Review Focus 2)", async () => {
    const s = server((pts, n) => (n === 2 ? problemResponse(429, "sandbox-limit") : { accepted: pts.length }));
    const { result } = await start(s.api);
    await advance(2500);
    expect(s.posts()).toHaveLength(2);
    expect(result.current.status).toBe("limit");
    expect(result.current.message).toBe("This demo session has used all its changes.");
    await advance(60000);
    expect(s.posts()).toHaveLength(2);
    expect((await loadRun("r1"))?.sentCount).toBe(50);
  });

  test("a plain 429 backs off and carries on", async () => {
    const s = server((pts, n) => (n === 2 ? problemResponse(429, "rate-limited") : { accepted: pts.length }));
    const { result } = await start(s.api);
    await advance(60000);
    expect(result.current.status).toBe("done");
  });

  test("401 sets ended, stops and writes nothing more", async () => {
    const s = server((pts, n) => (n === 2 ? problemResponse(401, "session-expired") : { accepted: pts.length }));
    const { result } = await start(s.api);
    await advance(2500);
    await act(async () => {
      await AsyncStorage.clear();
    });
    await advance(60000);
    expect(result.current.status).toBe("ended");
    expect(s.posts()).toHaveLength(2);
    expect(await loadRun("r1")).toBeNull();
  });

  test.each([
    [422, "too-many-points", "full"],
    [422, "out-of-window", "error"],
    [413, "too-large", "error"],
    [415, "unsupported-media", "error"],
  ])("%i %s stops sending with status %s and a message (F10)", async (status, type, expected) => {
    const s = server(() => problemResponse(status, type));
    const { result } = await start(s.api);
    await advance(60000);
    expect(s.posts()).toHaveLength(1);
    expect(result.current.status).toBe(expected);
    expect(result.current.message).toBeTruthy();
  });

  test("sentCount is saved after each accepted batch", async () => {
    const s = server();
    await start(s.api);
    await advance(0);
    expect((await loadRun("r1"))?.sentCount).toBe(50);
    await advance(2500);
    expect((await loadRun("r1"))?.sentCount).toBe(100);
    expect((await loadRun("r1"))?.acceptedTotal).toBe(100);
    expect((await loadRun("r1"))?.startSelfieDone).toBe(true);
  });

  test("unmounting stops the replay", async () => {
    const s = server();
    const { unmount } = await start(s.api);
    await advance(0);
    await act(async () => unmount());
    await advance(60000);
    expect(s.posts()).toHaveLength(1);
  });

  test("the short track ends done whatever the distance", async () => {
    const s = server();
    const { result } = await start(s.api, { ...baseState, trackId: "short" });
    await advance(60000);
    expect(s.posts()).toHaveLength(6);
    expect(result.current.status).toBe("done");
    expect(result.current.acceptedTotal).toBe(300);
  });
});
