import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import Challenges from "../../app/challenges/index";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, personaEnrollment, session } from "../fixtures";
import { renderScreen } from "../render";

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "challenges/index": Challenges,
  index: () => <Text>Landing</Text>,
  "enrollments/[enrollmentId]/index": () => <Text>Stamp detail page</Text>,
};

const challenges = [
  { slug: "miles-50", title: "50 Mile Challenge", goal_m: 80467 },
  { slug: "miles-100", title: "100 Mile Challenge", goal_m: 160934 },
];
const newEnrollment = {
  ...personaEnrollment,
  id: "77777777-7777-4777-8777-777777777777",
  challenge_slug: "miles-50",
  title: "50 Mile Challenge",
  progress_m: 0,
  goal_m: 80467,
  stamps_earned: 0,
  stamps_total: 5,
};

function open(fake: ReturnType<typeof fakeApi>) {
  return renderScreen(routes, {
    initialUrl: "/challenges",
    api: fake,
    session: live,
    activeDogId: biscuit.id,
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Pick a challenge", () => {
  test("shows both challenges with empty stamps, the box contents and no price", async () => {
    await open(
      fakeApi({
        "GET /api/v1/dogs": () => [biscuit],
        "GET /api/v1/challenges": () => challenges,
        "GET /api/v1/enrollments": () => [],
      }),
    );
    expect(await screen.findByRole("header", { name: "50 Mile Challenge" })).toBeOnTheScreen();
    expect(screen.getByRole("header", { name: "100 Mile Challenge" })).toBeOnTheScreen();
    expect(screen.getAllByTestId("stamp-empty")).toHaveLength(15);
    expect(screen.queryAllByTestId("stamp-earned")).toHaveLength(0);
    expect(screen.getAllByText("Medal, collar charm, framed finish photo")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Join with Biscuit" })).toHaveLength(2);
    expect(JSON.stringify(screen.toJSON())).not.toContain("$");
  });

  test("the challenge Biscuit is in says so and opens its stamp card", async () => {
    await open(
      fakeApi({
        "GET /api/v1/dogs": () => [biscuit],
        "GET /api/v1/challenges": () => challenges,
        "GET /api/v1/enrollments": () => [personaEnrollment],
      }),
    );
    expect(await screen.findByText("Biscuit is in this one")).toBeOnTheScreen();
    expect(screen.getAllByRole("button", { name: "Join with Biscuit" })).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Open the stamp card" }));
    expect(await screen.findByText("Stamp detail page")).toBeOnTheScreen();
  });

  test("Join with Biscuit enrolls the dog and opens the new stamp card", async () => {
    let enrolled = false;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/challenges": () => challenges,
      "GET /api/v1/enrollments": () => (enrolled ? [newEnrollment] : []),
      "POST /api/v1/challenges/:slug/enroll": () => {
        enrolled = true;
        return newEnrollment;
      },
    });
    await open(fake);
    const joins = await screen.findAllByRole("button", { name: "Join with Biscuit" });
    await fireEvent.press(joins[0]!);
    expect(await screen.findByText("Stamp detail page")).toBeOnTheScreen();
    const post = fake.calls.find((c) => c.method === "POST");
    expect(post?.path).toBe("/api/v1/challenges/miles-50/enroll");
    expect(post?.body).toEqual({ dog_id: biscuit.id });
  });

  test("a 409 already-enrolled opens the existing stamp card", async () => {
    let known = false;
    const fake = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "GET /api/v1/challenges": () => challenges,
      "GET /api/v1/enrollments": () => (known ? [newEnrollment] : []),
      "POST /api/v1/challenges/:slug/enroll": () => {
        known = true;
        return problemResponse(409, "already-enrolled");
      },
    });
    await open(fake);
    const joins = await screen.findAllByRole("button", { name: "Join with Biscuit" });
    await fireEvent.press(joins[0]!);
    expect(await screen.findByText("Stamp detail page")).toBeOnTheScreen();
  });

  test("a 409 whose enrollment cannot be found shows the message", async () => {
    await open(
      fakeApi({
        "GET /api/v1/dogs": () => [biscuit],
        "GET /api/v1/challenges": () => challenges,
        "GET /api/v1/enrollments": () => [],
        "POST /api/v1/challenges/:slug/enroll": () => problemResponse(409, "already-enrolled"),
      }),
    );
    const joins = await screen.findAllByRole("button", { name: "Join with Biscuit" });
    await fireEvent.press(joins[0]!);
    await waitFor(() =>
      expect(screen.getByText("That dog is already in this challenge.")).toBeOnTheScreen(),
    );
  });
});
