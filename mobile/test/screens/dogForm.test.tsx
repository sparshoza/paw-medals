import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Text, TextInput, View } from "react-native";
import NewDog from "../../app/dogs/new";
import EditDog from "../../app/dogs/[dogId]/edit";
import { mapValidationDetail } from "../../src/features/DogForm";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, pretzel, session } from "../fixtures";
import { renderScreen } from "../render";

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
  "dogs/new": NewDog,
  "dogs/[dogId]/edit": EditDog,
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
};

const created = { ...pretzel, id: "44444444-4444-4444-8444-444444444444" };

function api(extra: Record<string, () => unknown> = {}) {
  return fakeApi({
    "GET /api/v1/dogs": () => [biscuit, pretzel],
    ...extra,
  });
}

async function fillNew(name: string, weight: string, birthdate?: string) {
  await fireEvent.changeText(await screen.findByLabelText("Name"), name);
  await fireEvent.press(screen.getByRole("button", { name: "Breed" }));
  await fireEvent.changeText(await screen.findByLabelText("Search breeds"), "dach");
    await fireEvent.press(await screen.findByRole("button", { name: "Dachshund" }));
  await fireEvent.changeText(screen.getByLabelText("Weight in pounds"), weight);
  if (birthdate) {
    await fireEvent.press(screen.getByRole("button", { name: "Birthdate" }));
    await fireEvent.changeText(await screen.findByTestId("native-date"), birthdate);
  }
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("mapValidationDetail", () => {
  test("splits field messages and keeps the rest for the form", () => {
    expect(
      mapValidationDetail("weight_lb: Input should be greater than 0; name: Too short; odd thing"),
    ).toEqual({
      weight_lb: "Input should be greater than 0",
      name: "Too short",
      form: "odd thing",
    });
    expect(mapValidationDetail("Something else")).toEqual({ form: "Something else" });
    expect(mapValidationDetail("body.birthdate: bad date")).toEqual({ birthdate: "bad date" });
    expect(mapValidationDetail("birthdate cannot be in the future")).toEqual({
      birthdate: "birthdate cannot be in the future",
    });
    expect(mapValidationDetail("weight_lb cannot be null.")).toEqual({
      weight_lb: "weight_lb cannot be null.",
    });
    expect(mapValidationDetail("names are odd")).toEqual({ form: "names are odd" });
  });
});

describe("add a dog", () => {
  test("weight shows the division and the line under it", async () => {
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: api() });
    await fireEvent.changeText(await screen.findByLabelText("Weight in pounds"), "30");
    expect(screen.getByText("medium")).toBeTruthy();
    expect(screen.getByText("Divisions keep small dogs racing small dogs.")).toBeTruthy();
  });

  test("the division sits on the lower bound", async () => {
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: api() });
    const weight = await screen.findByLabelText("Weight in pounds");
    const cases: [string, string][] = [
      ["9.9", "toy"],
      ["10", "small"],
      ["25", "medium"],
      ["50", "large"],
      ["90", "large"],
      ["90.5", "giant"],
    ];
    for (const [lb, division] of cases) {
      await fireEvent.changeText(weight, lb);
      expect(screen.getByText(division)).toBeTruthy();
    }
    await fireEvent.changeText(weight, "251");
    expect(screen.queryByText("Divisions keep small dogs racing small dogs.")).toBeNull();
    expect(screen.queryByText("giant")).toBeNull();
  });

  test("a senior birthdate shows the senior line with the typed name", async () => {
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: api() });
    await fillNew("Pretzel", "20", "2017-05-02");
    expect(screen.getByText("Pretzel also races on the senior board.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Pretzel" })).toBeTruthy();
  });

  test("a 422 detail lands under the weight field", async () => {
    const a = api({
      "POST /api/v1/dogs": () =>
        problemResponse(422, "validation-error", "weight_lb: Input should be greater than 0"),
    });
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await fillNew("Pretzel", "20", "2017-05-02");
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    expect(await screen.findByText("Input should be greater than 0")).toBeTruthy();
    expect(screen.getByLabelText("Weight in pounds").props.accessibilityHint).toBe(
      "Input should be greater than 0",
    );
  });

  test("an empty name focuses the name field and shows its error without a request", async () => {
    const a = api();
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await screen.findByLabelText("Name");
    jest.mocked(TextInput.prototype.focus).mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Add a dog" }));
    expect(await screen.findByText("Give your dog a name.")).toBeTruthy();
    // The mocked TextInput shares one focus spy across instances.
    expect(TextInput.prototype.focus).toHaveBeenCalled();
    expect(a.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  test("a breed-only error focuses the breed button and is announced with its field", async () => {
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: api() });
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Pretzel");
    await fireEvent.changeText(screen.getByLabelText("Weight in pounds"), "20");
    await fireEvent.press(screen.getByRole("button", { name: "Birthdate" }));
    await fireEvent.changeText(await screen.findByTestId("native-date"), "2017-05-02");
    const focus = jest.mocked(View.prototype.focus);
    focus.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    const message = await screen.findByText("Pick a breed. Mixed breed is at the top of the list.");
    expect(message.parent?.parent?.props.accessibilityLiveRegion).toBe("polite");
    expect(focus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Breed" }).props.accessibilityHint).toBe(
      "Pick a breed. Mixed breed is at the top of the list.",
    );
  });

  test("a birthdate-only error focuses the birthdate control", async () => {
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: api() });
    await fireEvent.changeText(await screen.findByLabelText("Name"), "Pretzel");
    await fireEvent.press(screen.getByRole("button", { name: "Breed" }));
    await fireEvent.changeText(await screen.findByLabelText("Search breeds"), "dach");
    await fireEvent.press(await screen.findByRole("button", { name: "Dachshund" }));
    await fireEvent.changeText(screen.getByLabelText("Weight in pounds"), "20");
    const focus = jest.mocked(View.prototype.focus);
    focus.mockClear();
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    await screen.findByText("Pick a date from 1996-01-01 up to today.");
    expect(focus).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Birthdate" }).props.accessibilityHint).toBe(
      "Pick a date from 1996-01-01 up to today.",
    );
  });

  test("a form-level error is announced", async () => {
    const spy = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const a = api({ "POST /api/v1/dogs": () => problemResponse(500, "internal-error") });
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await fillNew("Pretzel", "20", "2017-05-02");
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    const text = await screen.findByText("Something went wrong on our side. Try again.");
    expect(spy).toHaveBeenCalledWith("Something went wrong on our side. Try again.");
    let node = text.parent;
    while (node && node.props.accessibilityRole !== "alert") node = node.parent;
    expect(node?.props.accessibilityLiveRegion).toBe("polite");
  });

  test("a server birthdate rejection without a field prefix lands under the birthdate", async () => {
    const spy = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    spy.mockClear();
    const a = api({
      "POST /api/v1/dogs": () => problemResponse(422, "validation-error", "birthdate cannot be in the future"),
    });
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await fillNew("Pretzel", "20", "2017-05-02");
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    expect(await screen.findByText("birthdate cannot be in the future")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Birthdate" }).props.accessibilityHint).toBe(
      "birthdate cannot be in the future",
    );
    expect(spy).not.toHaveBeenCalled();
  });

  test("shows Saving while pending, then the new dog is active and the screen leaves", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const pending = fakeApi({
      "GET /api/v1/dogs": () => [biscuit],
      "POST /api/v1/dogs": () => created,
    });
    const realFetch = pending.fetch;
    const wrapped = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      if (req.method === "POST") await gate;
      return realFetch(input, init);
    }) as typeof fetch;
    await renderScreen(routes, {
      initialUrl: "/dogs/new",
      session: live,
      api: { fetch: wrapped, calls: pending.calls },
    });
    await fillNew("Pretzel", "20", "2017-05-02");
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    expect(await screen.findByRole("button", { name: "Saving" })).toBeTruthy();
    release();
    await waitFor(() => expect(screen.getByText("Dog page")).toBeTruthy());
    expect(await AsyncStorage.getItem("activeDog")).toBe(JSON.stringify(created.id));
    const post = pending.calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({
      name: "Pretzel",
      breed: "Dachshund",
      weight_lb: 20,
      birthdate: "2017-05-02",
    });
  });

  test("an 80 character name is sent unchanged", async () => {
    const name = "P".repeat(80);
    const a = api({ "POST /api/v1/dogs": () => ({ ...created, name }) });
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await fillNew(name, "20", "2017-05-02");
    await fireEvent.press(screen.getByRole("button", { name: `Add ${name}` }));
    await waitFor(() => expect(a.calls.some((c) => c.method === "POST")).toBe(true));
    expect(a.calls.find((c) => c.method === "POST")?.body).toMatchObject({ name });
  });

  test("weight over 250 is refused before any request", async () => {
    const a = api();
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await fillNew("Pretzel", "251", "2017-05-02");
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    expect(await screen.findByText("Weight must be more than 0 and at most 250 pounds.")).toBeTruthy();
    expect(a.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  test("a birthdate before 1996 is refused before any request", async () => {
    const a = api();
    await renderScreen(routes, { initialUrl: "/dogs/new", session: live, api: a });
    await fillNew("Pretzel", "20", "1995-12-31");
    await fireEvent.press(screen.getByRole("button", { name: "Add Pretzel" }));
    expect(await screen.findByText("Pick a date from 1996-01-01 up to today.")).toBeTruthy();
    expect(a.calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});

describe("edit a dog", () => {
  test("shows the division note, Save changes, and sends PATCH", async () => {
    const a = api({
      "PATCH /api/v1/dogs/:id": () => ({ ...pretzel, weight_lb: 26, division: "medium" }),
    });
    await renderScreen(routes, {
      initialUrl: `/dogs/${pretzel.id}/edit`,
      session: live,
      api: a,
      activeDogId: pretzel.id,
    });
    expect(
      await screen.findByText("A race already run keeps the division it was run in."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Name").props.value).toBe("Pretzel");
    await fireEvent.changeText(screen.getByLabelText("Weight in pounds"), "26");
    await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(a.calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = a.calls.find((c) => c.method === "PATCH");
    expect(patch?.path).toBe(`/api/v1/dogs/${pretzel.id}`);
    expect(patch?.body).toMatchObject({ weight_lb: 26 });
  });
});
