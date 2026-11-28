import { fireEvent, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import FinishChallenge from "../../app/enrollments/[enrollmentId]/finish";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, personaEnrollment, session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: () => true }));
jest.mock("../../src/config", () => ({
  config: new Proxy({}, { get: (_t, k) => (k === "demoMode" ? true : "") }),
}));

/** jest-expo turns a bundled image into { testUri } with its path. */
const fileOf = (el: { props: { source?: unknown } }) =>
  String((el.props.source as { testUri: string }).testUri).split("/").pop();
const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const ENR = personaEnrollment.id;
const SELFIE = { selfie_id: "66666666-6666-4666-8666-666666666666", taken_at: "2026-11-28T14:00:00Z" };
const reached = { ...personaEnrollment, progress_m: personaEnrollment.goal_m, stamps_earned: 10 };
const routes = {
  "enrollments/[enrollmentId]/finish": FinishChallenge,
  "enrollments/[enrollmentId]/reward": () => <Text>Reward page</Text>,
  "enrollments/[enrollmentId]/index": () => <Text>Stamp card page</Text>,
  index: () => <Text>Landing</Text>,
};

function apiWith(finish: () => unknown) {
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/enrollments": () => [reached],
    "POST /api/v1/demo/selfies": () => SELFIE,
    "POST /api/v1/enrollments/:id/finish": finish,
  });
}

async function attachAndFinish() {
  await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Finish the challenge" }));
}

test("shows the heading and posts the finish with the selfie id", async () => {
  const api = apiWith(() => ({ ...reached, finished_at: "2026-11-28T14:00:00Z" }));
  await renderScreen(routes, { initialUrl: `/enrollments/${ENR}/finish`, api, session: live });
  const h1 = await screen.findByRole("header", { name: "Biscuit walked 100 miles" });
  expect(h1.props["aria-level"]).toBe(1);
  expect(screen.queryByRole("header", { name: "Finish the challenge" })).toBeNull();
  // The selfie line is plain text under the one heading.
  expect(screen.queryByRole("header", { name: "And one at the finish. This one gets framed." })).toBeNull();
  expect(screen.getByText("And one at the finish. This one gets framed.")).toBeTruthy();
  // Biscuit is medium: the top of the fan and the attached frame are the medium selfie.
  const fan = screen.getAllByTestId("demo-photo", { includeHiddenElements: true });
  expect(fileOf(fan[fan.length - 1]!)).toBe("walk-1.png");
  await fireEvent.press(screen.getByRole("button", { name: "Use a demo photo" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Continue" }));
  expect(await screen.findByText("Finish photo attached")).toBeTruthy();
  expect(fileOf(screen.getByTestId("attached-photo", { includeHiddenElements: true }))).toBe("walk-1.png");
  await fireEvent.press(await screen.findByRole("button", { name: "Finish the challenge" }));
  expect(await screen.findByText("Reward page")).toBeTruthy();
  const post = api.calls.find((c) => c.path === `/api/v1/enrollments/${ENR}/finish`);
  expect(post?.body).toEqual({ selfie_id: SELFIE.selfie_id });
  expect(api.calls.filter((c) => c.path === "/api/v1/enrollments").length).toBeGreaterThan(1);
});

test("not-finished returns to the stamp card", async () => {
  const api = apiWith(() => problemResponse(409, "not-finished", "Not at the goal yet"));
  await renderScreen(routes, { initialUrl: `/enrollments/${ENR}/finish`, api, session: live });
  await screen.findByRole("header", { name: "Biscuit walked 100 miles" });
  await attachAndFinish();
  expect(await screen.findByText("Stamp card page")).toBeTruthy();
});

test("already-finished goes to the reward box", async () => {
  const api = apiWith(() => problemResponse(409, "already-finished"));
  await renderScreen(routes, { initialUrl: `/enrollments/${ENR}/finish`, api, session: live });
  await screen.findByRole("header", { name: "Biscuit walked 100 miles" });
  await attachAndFinish();
  expect(await screen.findByText("Reward page")).toBeTruthy();
});

test("bad-selfie returns to the selfie step with a retake message", async () => {
  const api = apiWith(() => problemResponse(422, "bad-selfie"));
  await renderScreen(routes, { initialUrl: `/enrollments/${ENR}/finish`, api, session: live });
  await screen.findByRole("header", { name: "Biscuit walked 100 miles" });
  await attachAndFinish();
  expect(await screen.findByText("Take the finish photo again.")).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Use a demo photo" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Finish the challenge" })).toBeNull();
});

test("an enrollment that is already finished goes straight to the reward box", async () => {
  const api = fakeApi({
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/enrollments": () => [{ ...reached, finished_at: "2026-11-28T14:00:00Z" }],
  });
  await renderScreen(routes, { initialUrl: `/enrollments/${ENR}/finish`, api, session: live });
  expect(await screen.findByText("Reward page")).toBeTruthy();
});

test("an enrollment that is not in the list still has a heading over the not-found line", async () => {
  const api = fakeApi({
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/enrollments": () => [],
  });
  await renderScreen(routes, { initialUrl: `/enrollments/${ENR}/finish`, api, session: live });
  expect(await screen.findByText("That is not here any more.", { exact: false })).toBeTruthy();
  expect(screen.getByRole("header", { name: "Finish the challenge" }).props["aria-level"]).toBe(1);
});
