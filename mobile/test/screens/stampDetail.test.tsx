import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import StampDetail from "../../app/enrollments/[enrollmentId]/index";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, personaEnrollment, personaEnrollmentDetail, session } from "../fixtures";
import { renderScreen } from "../render";

let mockDemo = true;
jest.mock("../../src/config", () => ({
  config: new Proxy({}, { get: (_t, k) => (k === "demoMode" ? mockDemo : "") }),
}));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "enrollments/[enrollmentId]/index": StampDetail,
  "enrollments/[enrollmentId]/finish": () => <Text>Finish page</Text>,
  "walks/track": () => <Text>Track page</Text>,
  "walks/new": () => <Text>New walk page</Text>,
  index: () => <Text>Landing</Text>,
};

const SHORTCUT_TITLE = "Short on time? Log the rest of Biscuit's walks.";
// Mirrors PERSONA_WALKS (days ago, metres) in src/paw_medals/sandbox/service.py.
const SEEDED: [number, number][] = [
  [14, 6800], [13, 7400], [12, 7100], [11, 8200], [10, 6900], [9, 7600], [8, 7300],
  [7, 6700], [6, 7900], [5, 7000], [4, 7500], [3, 6600], [2, 7223], [1, 6200],
]; // prettier-ignore
const NOW = new Date("2026-11-28T07:30:00Z");
const CAP = 16093;

function dateAgo(days: number): string {
  return new Date(NOW.getTime() - days * 86400000).toISOString().slice(0, 10);
}

/** A persona backend: per-day credit cap, progress derived from credited walks. */
function personaApi() {
  const used = new Map<string, number>(SEEDED.map(([d, m]) => [dateAgo(d), m]));
  let progress = personaEnrollment.progress_m;
  const view = () => ({
    progress_m: progress,
    goal_m: personaEnrollment.goal_m,
    stamps_earned: Math.min(10, Math.floor(progress / 16093.4)),
    stamps_total: 10,
    finished_at: null,
  });
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/enrollments": () => [{ ...personaEnrollment, ...view() }],
    "GET /api/v1/enrollments/:id": () => view(),
    "POST /api/v1/walks": ({ body }) => {
      const b = body as { distance_m: number; walked_on: string };
      const room = CAP - (used.get(b.walked_on) ?? 0);
      const credited = Math.max(0, Math.min(room, b.distance_m));
      used.set(b.walked_on, (used.get(b.walked_on) ?? 0) + credited);
      progress += credited;
      return { credited_m: credited, flagged: false };
    },
  });
}

// Fake only Date so the instant is fixed while timers and microtasks stay real.
const KEEP_REAL = [
  "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate",
  "nextTick", "queueMicrotask", "requestAnimationFrame", "cancelAnimationFrame",
  "requestIdleCallback", "cancelIdleCallback", "performance", "hrtime",
] as const; // prettier-ignore

function open(fake: ReturnType<typeof fakeApi>, id = personaEnrollment.id) {
  return renderScreen(routes, {
    initialUrl: `/enrollments/${id}`,
    api: fake,
    session: live,
    activeDogId: biscuit.id,
  });
}

beforeEach(async () => {
  mockDemo = true;
  await AsyncStorage.clear();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("Stamp card detail", () => {
  test("two taps in one frame post one run of walks", async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...KEEP_REAL] });
    const fake = personaApi();
    await open(fake);
    const button = await screen.findByRole("button", { name: "Log the rest of the walks" });
    await Promise.all([fireEvent.press(button), fireEvent.press(button)]);
    await screen.findByText("Biscuit did it. One photo to finish.");
    expect(fake.calls.filter((c) => c.method === "POST")).toHaveLength(6);
    await waitFor(() => expect(screen.queryByLabelText("Log the rest of the walks")).toBeNull());
  });

  test("shows the card, the daily rule and no walk list", async () => {
    await open(personaApi());
    expect(await screen.findByText("62.4")).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "100 Mile Challenge" })).toBeOnTheScreen();
    expect(screen.getByText("Up to 10 miles count per day")).toBeOnTheScreen();
    expect(screen.queryByText(/Walk history/i)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Start a walk" }));
    expect(await screen.findByText("Track page")).toBeOnTheScreen();
  });

  test("Add a walk by hand routes to the manual form", async () => {
    await open(personaApi());
    await fireEvent.press(await screen.findByRole("button", { name: "Add a walk by hand" }));
    expect(await screen.findByText("New walk page")).toBeOnTheScreen();
  });

  test("the shortcut card is labelled as a demo shortcut on the persona enrollment", async () => {
    await open(personaApi());
    expect(await screen.findByText(SHORTCUT_TITLE)).toBeOnTheScreen();
    expect(
      screen.getByText(
        "In this demo, a shortcut sends real walk entries across the last two weeks, each inside the daily cap.",
      ),
    ).toBeOnTheScreen();
  });

  test("no shortcut outside demo mode", async () => {
    mockDemo = false;
    await open(personaApi());
    await screen.findByText("62.4");
    expect(screen.queryByText(SHORTCUT_TITLE)).toBeNull();
  });

  test("a non-persona enrollment explains why there is no shortcut", async () => {
    const other = { ...personaEnrollment, id: "88888888-8888-4888-8888-888888888888" };
    await open(
      fakeApi({
        "GET /api/v1/dogs": () => [biscuit],
        "GET /api/v1/enrollments": () => [other],
        "GET /api/v1/enrollments/:id": () => personaEnrollmentDetail,
      }),
      other.id,
    );
    expect(
      await screen.findByText(
        "A new challenge takes more days than a demo session lasts. Biscuit's 100 miles is the one to finish here.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(SHORTCUT_TITLE)).toBeNull();
  });

  test("running the shortcut posts capped UTC-dated walks, refetches and reaches the goal", async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...KEEP_REAL] });
    const fake = personaApi();
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Log the rest of the walks" }));
    expect(await screen.findByText("Biscuit did it. One photo to finish.")).toBeOnTheScreen();
    // Said once, on the card itself, and the walk buttons give way to the card's own button.
    expect(screen.getAllByText(/did it/)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Start a walk" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Add a walk by hand" })).toBeNull();

    const posts = fake.calls.filter((c) => c.method === "POST" && c.path === "/api/v1/walks");
    const bodies = posts.map(
      (p) => p.body as { dog_id: string; distance_m: number; walked_on: string; source: string },
    );
    expect(bodies.slice(0, 3).map((b) => b.walked_on)).toEqual(["2026-11-28", "2026-11-13", "2026-11-27"]);
    expect(posts).toHaveLength(6);
    for (const b of bodies) {
      expect(b.distance_m).toBeLessThanOrEqual(12800);
      expect(b.source).toBe("manual");
      expect(b.dog_id).toBe(biscuit.id);
    }
    const trail = fake.calls.map((c) => `${c.method} ${c.path}`);
    expect(trail.lastIndexOf("GET /api/v1/enrollments")).toBeGreaterThan(
      trail.lastIndexOf("POST /api/v1/walks"),
    );

    await fireEvent.press(screen.getByRole("button", { name: "Take the finish selfie" }));
    expect(await screen.findByText("Finish page")).toBeOnTheScreen();
  });

  test("a failed walk stops the loop and says what happened", async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...KEEP_REAL] });
    let n = 0;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/enrollments": () => [personaEnrollment],
      "GET /api/v1/enrollments/:id": () => personaEnrollmentDetail,
      "POST /api/v1/walks": () => {
        n += 1;
        return n === 1 ? { credited_m: 12800, flagged: false } : problemResponse(429, "sandbox-limit");
      },
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Log the rest of the walks" }));
    await waitFor(() => expect(screen.getByText(/This demo session has used all its changes/)).toBeOnTheScreen());
    expect(screen.getByText(/Some walks were added/)).toBeOnTheScreen();
    expect(n).toBe(2);
  });

  test("a run that ends short of the goal says how far is left and frees the button", async () => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...KEEP_REAL] });
    let progress = personaEnrollment.progress_m;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/enrollments": () => [{ ...personaEnrollment, progress_m: progress }],
      "GET /api/v1/enrollments/:id": () => ({ ...personaEnrollmentDetail, progress_m: progress }),
      "POST /api/v1/walks": () => {
        // Credits are always 1 mile, so the loop ends after 8 requests, short of the goal.
        progress += 1609;
        return { credited_m: 1609, flagged: false };
      },
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Log the rest of the walks" }));
    expect(await screen.findByText(/Added walks\. 29\.6 miles still to go\./)).toBeOnTheScreen();
    expect(screen.getByLabelText("Log the rest of the walks")).toBeEnabled();
  });
});
