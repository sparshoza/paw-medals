import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text, TextInput } from "react-native";
import NewWalk from "../../app/walks/new";
import { localToday } from "../../src/domain/units";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, personaEnrollment, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";
import { ownerProp } from "../webProps";

jest.mock("../../src/ui/a11y", () => ({ announce: jest.fn() }));
jest.mock("@react-native-community/datetimepicker", () => {
  const { TextInput: Input } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onChange }: { onChange(e: { type: string }, d: Date): void }) => (
      <Input
        testID="native-date"
        onChangeText={(t: string) =>
          onChange({ type: "set" }, new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)), 12))
        }
      />
    ),
  };
});

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "walks/new": NewWalk,
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
};

type Walk = { credited_m: number; flagged: boolean };
let stamps = personaEnrollment.stamps_earned;

function echo(b: Record<string, unknown>): Walk {
  return { credited_m: b["distance_m"] as number, flagged: false };
}

function api(walk: (body: Record<string, unknown>) => Walk | Response = echo) {
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit, pretzel],
    "GET /api/v1/enrollments": () => [{ ...personaEnrollment, stamps_earned: stamps }],
    "POST /api/v1/walks": ({ body }) => walk(body as Record<string, unknown>),
  });
}

async function open(client = api(), activeDogId = biscuit.id) {
  await renderScreen(routes, { initialUrl: "/walks/new", session: live, api: client, activeDogId });
  await screen.findByLabelText("Distance in miles");
  return client;
}

const posts = (c: ReturnType<typeof api>) => c.calls.filter((x) => x.method === "POST" && x.path === "/api/v1/walks");

async function log(miles: string) {
  await fireEvent.changeText(screen.getByLabelText("Distance in miles"), miles);
  await fireEvent.press(screen.getByRole("button", { name: "Log the walk" }));
}

const LOOKED_AT = "Walks over 8 miles are looked at by a person. It still counts.";

beforeEach(async () => {
  stamps = personaEnrollment.stamps_earned;
  await AsyncStorage.clear();
});

describe("add a walk by hand", () => {
  test("posts 3.4 miles as 5472 m for the active dog on the local date", async () => {
    const c = await open(api(), pretzel.id);
    expect(screen.getByRole("radio", { name: /Pretzel/ }).props.accessibilityState.checked).toBe(true);
    await log("3.4");
    expect(await screen.findByText("Counted 3.4 miles for Pretzel.")).toBeTruthy();
    expect(posts(c)).toHaveLength(1);
    expect(posts(c)[0]?.body).toEqual({
      dog_id: pretzel.id,
      distance_m: 5472,
      walked_on: localToday(new Date()),
      source: "manual",
    });
  });

  test("another dog can be picked", async () => {
    const c = await open();
    await fireEvent.press(screen.getByRole("radio", { name: /Pretzel/ }));
    await log("1");
    await screen.findByText(/Counted 1.0 miles/);
    expect((posts(c)[0]?.body as { dog_id: string }).dog_id).toBe(pretzel.id);
  });

  test("a future date is blocked and nothing is sent", async () => {
    const c = await open();
    await fireEvent.press(screen.getByRole("button", { name: "Date" }));
    await fireEvent.changeText(await screen.findByTestId("native-date"), "2099-01-01");
    await log("2");
    expect(await screen.findByText("Pick today or an earlier day.")).toBeTruthy();
    expect(posts(c)).toHaveLength(0);
  });

  test("over 8 miles shows the look note before submit; 8 miles does not", async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText("Distance in miles"), "8");
    expect(screen.queryByText(LOOKED_AT)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Distance in miles"), "8.5");
    expect(screen.getByText(LOOKED_AT)).toBeTruthy();
  });

  test("over 62 miles is an inline error and nothing is sent", async () => {
    const c = await open();
    await log("63");
    expect(await screen.findByText("A walk can be up to 62 miles.")).toBeTruthy();
    expect(posts(c)).toHaveLength(0);
  });

  test("an empty distance asks for one", async () => {
    const c = await open();
    await fireEvent.press(screen.getByRole("button", { name: "Log the walk" }));
    expect(await screen.findByText("Enter how far the walk was, in miles.")).toBeTruthy();
    expect(posts(c)).toHaveLength(0);
  });

  test("an invalid distance focuses the field and the error is tied to it", async () => {
    await open();
    jest.mocked(TextInput.prototype.focus).mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Log the walk" }));
    const message = await screen.findByText("Enter how far the walk was, in miles.");
    expect(TextInput.prototype.focus).toHaveBeenCalled();
    const id = ownerProp(screen.getByLabelText("Distance in miles"), "aria-describedby");
    expect(typeof id).toBe("string");
    expect(ownerProp(message, "nativeID") ?? message.props.nativeID).toBe(id);
  });

  test("partial credit says how much counted and why", async () => {
    await open(api(() => ({ credited_m: 3380, flagged: false })));
    await log("3.4");
    expect(await screen.findByText("Counted 2.1 of 3.4 miles. Biscuit reached the 10 mile daily limit.")).toBeTruthy();
  });

  test("zero credit says the day was full", async () => {
    await open(api(() => ({ credited_m: 0, flagged: false })));
    await log("3.4");
    expect(await screen.findByText("Biscuit already has 10 miles for that day, so this one was not counted.")).toBeTruthy();
  });

  test("a flagged walk shows the held chip and a calm line, not an accusation", async () => {
    await open(api((b) => ({ credited_m: b["distance_m"] as number, flagged: true })));
    await log("9");
    expect(await screen.findByLabelText("Held for a look")).toBeTruthy();
    expect(screen.getByText(LOOKED_AT)).toBeTruthy();
    expect(screen.getByText("Counted 9.0 miles for Biscuit.")).toBeTruthy();
  });

  test("an unflagged walk has no chip", async () => {
    await open();
    await log("2");
    await screen.findByText("Counted 2.0 miles for Biscuit.");
    expect(screen.queryByLabelText("Held for a look")).toBeNull();
  });

  test("a stamp lands on the card when stamps_earned rises", async () => {
    const c = api(() => {
      stamps = 7;
      return { credited_m: 5472, flagged: false };
    });
    await open(c);
    await log("3.4");
    expect(await screen.findByText("A new stamp for Biscuit")).toBeTruthy();
    expect(c.calls.filter((x) => x.path === "/api/v1/enrollments")).toHaveLength(2);
    // The stamp it earned, drawn as on the stamp route, never the finisher medal.
    const stamp = screen.getByTestId("paw-stamp", { includeHiddenElements: true });
    expect(ownerProp(stamp, "width")).toBe(32);
    expect(screen.queryByTestId("medal-stamp", { includeHiddenElements: true })).toBeNull();
  });

  test("no stamp line when the stamps did not change", async () => {
    await open();
    await log("3.4");
    await screen.findByText("Counted 3.4 miles for Biscuit.");
    expect(screen.queryByText(/A new stamp/)).toBeNull();
  });

  test("Done returns to Home", async () => {
    await open();
    await log("3.4");
    await fireEvent.press(await screen.findByRole("button", { name: "Done" }));
    expect(await screen.findByText("Home page")).toBeTruthy();
  });

  test("a double tap posts once", async () => {
    const c = await open();
    await fireEvent.changeText(screen.getByLabelText("Distance in miles"), "3.4");
    const button = screen.getByRole("button", { name: "Log the walk" });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await screen.findByText("Counted 3.4 miles for Biscuit.");
    expect(posts(c)).toHaveLength(1);
  });

  test("a server problem shows its words and the walk can be sent again", async () => {
    let fail = true;
    const c = await open(api((b) => (fail ? problemResponse(429, "sandbox-limit") : echo(b))));
    await log("3.4");
    expect(await screen.findByText("This demo session has used all its changes.")).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Log the walk" }));
    expect(await screen.findByText("Counted 3.4 miles for Biscuit.")).toBeTruthy();
    await waitFor(() => expect(posts(c)).toHaveLength(2));
  });
});
