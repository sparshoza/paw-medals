import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import RunSelfie from "../../app/runs/[runId]/selfie";
import { isWeb } from "../../src/platform";
import { fakeApi, problemResponse } from "../fakeApi";
import { session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: jest.fn() }));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const RUN = "55555555-5555-4555-8555-555555555555";
const SELFIE = { selfie_id: "66666666-6666-4666-8666-666666666666", taken_at: "2026-11-28T14:00:00Z" };
const routes = {
  "runs/[runId]/selfie": RunSelfie,
  "runs/[runId]/live": () => <Text>Live page</Text>,
  "runs/[runId]/result": () => <Text>Result page</Text>,
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
};
const stored = {
  raceSlug: "r",
  dogId: "d",
  startedAt: "2026-11-28T14:00:00Z",
  mode: "replay",
  trackId: "good_5k",
  sentCount: 0,
  points: [],
  queued: [],
  acceptedTotal: 0,
  startSelfieDone: false,
};

beforeEach(async () => {
  (isWeb as jest.Mock).mockReturnValue(true);
  await AsyncStorage.clear();
  await AsyncStorage.setItem(`run:${RUN}`, JSON.stringify(stored));
});

test("start attaches a demo photo, marks it done and opens the live run", async () => {
  const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=start`, api, session: live });
  // One heading: the photo line itself is the h1, no generic "Selfie" label above it.
  const h1 = await screen.findByRole("header", { name: "A photo of you two at the start line" });
  expect(h1.props["aria-level"]).toBe(1);
  expect(screen.queryByRole("header", { name: "Selfie" })).toBeNull();
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByText("Live page")).toBeTruthy();
  const saved = JSON.parse((await AsyncStorage.getItem(`run:${RUN}`)) ?? "{}");
  expect(saved.startSelfieDone).toBe(true);
  expect(saved.raceSlug).toBe("r");
  expect(api.calls[0]?.path).toBe("/api/v1/demo/selfies");
});

test("finish posts the finish once and lands on the result", async () => {
  const api = fakeApi({
    "POST /api/v1/demo/selfies": () => SELFIE,
    "POST /api/v1/runs/:id/finish": () => ({}),
  });
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=finish`, api, session: live });
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  const go = await screen.findByRole("button", { name: "Continue" });
  await fireEvent.press(go);
  await fireEvent.press(go);
  expect(await screen.findByText("Result page")).toBeTruthy();
  expect(api.calls.filter((c) => c.path === `/api/v1/runs/${RUN}/finish`)).toHaveLength(1);
});

test("a finished run sends the visitor to the result", async () => {
  const api = fakeApi({ "POST /api/v1/demo/selfies": () => problemResponse(409, "no-active-session") });
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=start`, api, session: live });
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  expect(await screen.findByText("Result page")).toBeTruthy();
});

test("Pause and leave returns to the Race tab", async () => {
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=start`, api: fakeApi({}), session: live });
  await fireEvent.press(await screen.findByRole("button", { name: "Pause and leave" }));
  await waitFor(() => expect(screen.getByText("Race page")).toBeTruthy());
});

const summary = {
  id: RUN,
  race_slug: "dog-5k-2026-11-27",
  race_title: "Dog 5K, Nov 27 to Dec 3",
  dog_id: "dog-1",
  status: "open",
  started_at: "2026-11-28T13:55:00Z",
  finished_at: null,
  distance_m: null,
  elapsed_s: null,
};

test("with no stored run, start still records the photo so resume does not ask again", async () => {
  await AsyncStorage.removeItem(`run:${RUN}`);
  const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE, "GET /api/v1/runs": () => [summary] });
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=start`, api, session: live });
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByText("Live page")).toBeTruthy();
  const saved = JSON.parse((await AsyncStorage.getItem(`run:${RUN}`)) ?? "{}");
  expect(saved.startSelfieDone).toBe(true);
});

test("with no stored run, the record takes the run's start time from the server, not the phone clock", async () => {
  await AsyncStorage.removeItem(`run:${RUN}`);
  const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE, "GET /api/v1/runs": () => [summary] });
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=start`, api, session: live });
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByText("Live page")).toBeTruthy();
  const saved = JSON.parse((await AsyncStorage.getItem(`run:${RUN}`)) ?? "{}");
  expect(saved.startedAt).toBe("2026-11-28T13:55:00Z");
  expect(saved.raceSlug).toBe("dog-5k-2026-11-27");
  expect(saved.dogId).toBe("dog-1");
});

test("with no stored run and no run list, nothing is written from the phone clock", async () => {
  await AsyncStorage.removeItem(`run:${RUN}`);
  const api = fakeApi({
    "POST /api/v1/demo/selfies": () => SELFIE,
    "GET /api/v1/runs": () => problemResponse(503, "unavailable"),
  });
  await renderScreen(routes, { initialUrl: `/runs/${RUN}/selfie?kind=start`, api, session: live });
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByText("Live page")).toBeTruthy();
  expect(await AsyncStorage.getItem(`run:${RUN}`)).toBeNull();
});
