import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { isWeb } from "../platform";
import { fakeApi, problemResponse } from "../../test/fakeApi";
import { session } from "../../test/fixtures";
import { renderScreen } from "../../test/render";
import { RewardBox } from "./RewardBox";
import { shareImage } from "./share";

jest.mock("../config", () => ({
  config: { apiUrl: "http://api.test", demoUrl: "https://demo.test", demoMode: true },
}));
jest.mock("../platform", () => ({ isWeb: jest.fn() }));
jest.mock("../api/images", () => jest.requireActual("../api/images.web"));
jest.mock("./share", () => ({ shareImage: jest.fn().mockResolvedValue("shared"), saveImage: jest.fn() }));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const ENR = "33333333-3333-4333-8333-333333333333";
const RUN = "55555555-5555-4555-8555-555555555555";

function png(): Response {
  return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "Content-Type": "image/png" } });
}

const realFetch = global.fetch;
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;
const revoke = jest.fn();
beforeEach(() => {
  (isWeb as jest.Mock).mockReturnValue(true);
  (shareImage as jest.Mock).mockClear();
  revoke.mockClear();
  let n = 0;
  URL.createObjectURL = jest.fn(() => `blob:img-${n++}`);
  URL.revokeObjectURL = revoke;
});
afterEach(() => {
  global.fetch = realFetch;
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

async function show(api: ReturnType<typeof fakeApi>, box: Parameters<typeof RewardBox>[0]) {
  global.fetch = api.fetch;
  return renderScreen(
    { box: () => <RewardBox {...box} />, desk: () => null, index: () => <Text>Landing</Text> },
    { initialUrl: "/box", api, session: live },
  );
}

const challenge = { kind: "challenge", enrollmentId: ENR, dogName: "Biscuit", title: "100 Mile Challenge" } as const;
const race = {
  kind: "race",
  runId: RUN,
  dogName: "Biscuit",
  medalName: "November 5K Medal",
  raceTitle: "Dog 5K, Nov 27 to Dec 3",
} as const;
const podiumRace = { ...race, podium: true } as const;

const CHALLENGE_ROUTES = {
  "GET /api/v1/enrollments/:id/reward/print.png": png,
  "GET /api/v1/enrollments/:id/reward/card.png": png,
};
const PRINT_ALT = "Framed finish photo of Biscuit, 100 Mile Challenge";
const RACE_ALT = "Framed finish photo of Biscuit, Dog 5K, Nov 27 to Dec 3";

test("challenge box requests the print and the card with the bearer token", async () => {
  const api = fakeApi(CHALLENGE_ROUTES);
  await show(api, challenge);
  const print = await screen.findByLabelText(PRINT_ALT);
  const flat = StyleSheet.flatten(print.props.style) ?? {};
  expect(flat.transform).toBeUndefined();
  expect(flat.borderWidth).toBeUndefined();
  expect(api.calls.map((c) => c.path).sort()).toEqual([
    `/api/v1/enrollments/${ENR}/reward/card.png`,
    `/api/v1/enrollments/${ENR}/reward/print.png`,
  ]);
  expect(api.calls.every((c) => c.headers.authorization === "Bearer test-token")).toBe(true);
  expect(screen.getByText("Finisher medal")).toBeTruthy();
  expect(screen.getByText("Collar charm")).toBeTruthy();
  expect(screen.getByText("Framed finish photo")).toBeTruthy();
});

test("placeholders hold the aspect ratios and the shipping line links to the desk", async () => {
  await show(fakeApi(CHALLENGE_ROUTES), challenge);
  const ratio = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style)?.aspectRatio;
  expect(ratio("reward-print-box")).toBeCloseTo(4 / 5);
  expect(ratio("reward-card-box")).toBeCloseTo(3 / 2);
  await screen.findByLabelText(PRINT_ALT);
  expect(
    screen.getByText("Shipping is simulated in this demo. The review desk shows the order waiting to be packed."),
  ).toBeTruthy();
  // One shipping line, not the same fact twice.
  expect(screen.queryByText("The demo does not ship anything.")).toBeNull();
  expect(screen.getByRole("link", { name: "Open the review desk" })).toBeTruthy();
});

test("the podium placeholder is square", async () => {
  const api = fakeApi({ "GET /api/v1/runs/:id/print.png": png, "GET /api/v1/runs/:id/podium.png": png });
  await show(api, podiumRace);
  expect(StyleSheet.flatten(screen.getByTestId("reward-podium-box").props.style)?.aspectRatio).toBe(1);
  await screen.findByText("Podium print");
});

test("challenge buttons: share the photo, share the card, save on web", async () => {
  await show(fakeApi(CHALLENGE_ROUTES), challenge);
  await screen.findByLabelText(PRINT_ALT);
  expect(screen.getByRole("button", { name: "Share the card" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  // Save keeps an empty line under it for its reason, so nothing shifts while a share runs.
  expect(screen.getByTestId("button-reason-slot")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Share the photo" }));
  expect(shareImage).toHaveBeenCalledWith({
    path: `/api/v1/enrollments/${ENR}/reward/print.png`,
    token: "test-token",
    uri: expect.stringMatching(/^blob:img-/),
    filename: "biscuit-finish-photo.png",
    message: "Biscuit finished the 100 Mile Challenge. Paw Medals https://demo.test",
  });
});

test("the Save button is web only", async () => {
  (isWeb as jest.Mock).mockReturnValue(false);
  await show(fakeApi(CHALLENGE_ROUTES), challenge);
  await screen.findByLabelText(PRINT_ALT);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("race box: a 404 on the podium print shows no podium item and no error", async () => {
  const api = fakeApi({
    "GET /api/v1/runs/:id/print.png": png,
    "GET /api/v1/runs/:id/podium.png": () => problemResponse(404, "not-found"),
  });
  await show(api, podiumRace);
  await screen.findByLabelText(RACE_ALT);
  expect(screen.getByText("November 5K Medal")).toBeTruthy();
  expect(screen.getByText("Framed finish photo")).toBeTruthy();
  expect(screen.queryByText("Podium print")).toBeNull();
  expect(screen.queryByText("Collar charm")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("button", { name: "Share the podium print" })).toBeNull();
});

test("race box: a podium print adds its item and share button", async () => {
  const api = fakeApi({ "GET /api/v1/runs/:id/print.png": png, "GET /api/v1/runs/:id/podium.png": png });
  await show(api, podiumRace);
  expect(await screen.findByText("Podium print")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Share the podium print" })).toBeTruthy();
});

test("in the box: every icon sits in a 32 px slot, so the item text lines up", async () => {
  const api = fakeApi({ "GET /api/v1/runs/:id/print.png": png, "GET /api/v1/runs/:id/podium.png": png });
  await show(api, podiumRace);
  await screen.findByText("Podium print");
  const slots = screen.getAllByTestId("box-item-icon", { includeHiddenElements: true });
  // The medal badge, the camera and the rosette.
  expect(slots).toHaveLength(3);
  for (const slot of slots) {
    const flat = StyleSheet.flatten(slot.props.style);
    expect(flat.width).toBe(32);
    expect(flat.alignItems).toBe("center");
  }
});

test("race box: sharing the photo is the filled primary, the podium print an outline, stacked 8 px apart", async () => {
  const api = fakeApi({ "GET /api/v1/runs/:id/print.png": png, "GET /api/v1/runs/:id/podium.png": png });
  await show(api, podiumRace);
  await screen.findByText("Podium print");
  const photo = StyleSheet.flatten(screen.getByRole("button", { name: "Share the photo" }).props.style);
  const podium = StyleSheet.flatten(screen.getByRole("button", { name: "Share the podium print" }).props.style);
  expect(photo.borderWidth).toBe(0);
  expect(photo.backgroundColor).not.toBe("transparent");
  expect(photo.minHeight).toBe(56);
  expect(podium.borderWidth).toBe(1.5);
  expect(podium.minHeight).toBe(48);
  // Full width at every width, so a long label never wraps beside a short one.
  const row = StyleSheet.flatten(screen.getByTestId("share-buttons").props.style);
  expect(row.flexDirection ?? "column").toBe("column");
  expect(row.gap).toBe(8);
});

test("reward-unavailable on the print shows the missing-print line with a retry", async () => {
  let tries = 0;
  const api = fakeApi({
    "GET /api/v1/runs/:id/print.png": () => (++tries === 1 ? problemResponse(404, "reward-unavailable") : png()),
  });
  await show(api, race);
  expect(
    await screen.findByText(
      "The finish photo could not be loaded, so the print is missing. The rest of the box is here.",
    ),
  ).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByLabelText(RACE_ALT)).toBeTruthy();
});

test("leaving the box frees the object URLs", async () => {
  const view = await show(fakeApi(CHALLENGE_ROUTES), challenge);
  await screen.findByLabelText(PRINT_ALT);
  await view.unmount();
  expect(revoke).toHaveBeenCalledTimes(2);
});

test("a race that is not a top three never asks for or reserves the podium print", async () => {
  const api = fakeApi({ "GET /api/v1/runs/:id/print.png": png });
  await show(api, race);
  await screen.findByLabelText(RACE_ALT);
  expect(screen.queryByTestId("reward-podium-box")).toBeNull();
  expect(api.calls.map((c) => c.path)).toEqual([`/api/v1/runs/${RUN}/print.png`]);
});

test("an ended session on an image request ends the session instead of offering a retry", async () => {
  const api = fakeApi({
    "GET /api/v1/enrollments/:id/reward/print.png": () => problemResponse(401, "session-expired"),
    "GET /api/v1/enrollments/:id/reward/card.png": () => problemResponse(401, "session-expired"),
  });
  await show(api, challenge);
  expect(await screen.findByText("Landing")).toBeTruthy();
  expect(screen.queryByText("Could not reach the server. Check the connection and try again.")).toBeNull();
});
