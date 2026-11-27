import { screen } from "@testing-library/react-native";
import { Text } from "react-native";
import RewardBoxScreen from "../../app/enrollments/[enrollmentId]/reward";
import { fakeApi } from "../fakeApi";
import { biscuit, personaEnrollment, session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: () => false }));
jest.mock("../../src/features/RewardBox", () => ({
  RewardBox: () => {
    const { Text: T } = jest.requireActual("react-native");
    return <T>Box contents</T>;
  },
}));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const finished = { ...personaEnrollment, progress_m: personaEnrollment.goal_m, finished_at: "2026-11-28T14:00:00Z" };
const routes = {
  "enrollments/[enrollmentId]/reward": RewardBoxScreen,
  index: () => <Text>Landing</Text>,
};

test("one heading: the dog's finish is the h1, no generic Reward box label above it", async () => {
  const api = fakeApi({
    "GET /api/v1/dogs": () => [biscuit],
    "GET /api/v1/enrollments": () => [finished],
  });
  await renderScreen(routes, { initialUrl: `/enrollments/${finished.id}/reward`, api, session: live });
  const h1 = await screen.findByRole("header", { name: "Biscuit finished the 100 Mile Challenge" });
  expect(h1.props["aria-level"]).toBe(1);
  expect(screen.queryByRole("header", { name: "Reward box" })).toBeNull();
  expect(screen.getByText("Box contents")).toBeTruthy();
});
