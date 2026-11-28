import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Dimensions, Text } from "react-native";
import Index from "../../app/index";
import About from "../../app/about";
import { config } from "../../src/config";
import { useDogs } from "../../src/api/queries";
import { ROUTE_TITLES } from "../../src/ui/routeTitles";
import { fakeApi, problemResponse } from "../fakeApi";
import { biscuit, session } from "../fixtures";
import { renderScreen } from "../render";

const created = {
  token: "fresh-token",
  expires_at: "2099-01-01T00:00:00Z",
  persona_dog_id: biscuit.id,
  persona_enrollment_id: "33333333-3333-4333-8333-333333333333",
};
const routes = {
  index: Index,
  about: About,
  home: () => <Text>Home page</Text>,
  "dogs/new": () => <Text>New dog page</Text>,
};
const NOTE =
  "This is a demo with synthetic data. Every dog, walk and photo is invented. Your sandbox is private and clears itself after a day.";

const original = { ...config };
afterEach(() => {
  Object.assign(config, original);
});
beforeEach(async () => {
  await AsyncStorage.clear();
  // jest runs as a native platform, where a missing server address is a configuration error.
  config.apiUrlError = null;
});

function api(extra: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi({
    "GET /api/v1/health": () => ({ status: "ok" }),
    "POST /api/v1/sessions": () => created,
    ...extra,
  });
}
const sessionCalls = (a: { calls: { path: string }[] }) => a.calls.filter((c) => c.path === "/api/v1/sessions");

describe("landing", () => {
  test("warms the server with a health call on mount", async () => {
    const a = api();
    await renderScreen(routes, { initialUrl: "/", session: null, api: a });
    await waitFor(() => expect(a.calls.some((c) => c.method === "GET" && c.path === "/api/v1/health")).toBe(true));
    expect(sessionCalls(a)).toHaveLength(0);
  });

  test("shows the product line, the synthetic data note and the benchmark line", async () => {
    await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
    expect(await screen.findByRole("header", { name: "Walk it together, frame it forever" })).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(screen.getByText("Biscuit, 100 miles!")).toBeTruthy();
    expect(
      screen.getByText("Validates a 2,021 point 5K track in about 1.4 ms (p50, one thread, Intel Core i7-12700H laptop)"),
    ).toBeTruthy();
    expect(screen.getByText("Run this week's 5K and watch the server validate the GPS track")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Code on GitHub" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Benchmarks" })).toBeTruthy();
  });

  test("the start button shows a pending label, is disabled, then lands on home", async () => {
    const inner = api();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slow = {
      calls: inner.calls,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.endsWith("/sessions")) await gate;
        return inner.fetch(input, init);
      }) as typeof fetch,
    };
    const r = await renderScreen(routes, { initialUrl: "/", session: null, api: slow });
    await fireEvent.press(await screen.findByRole("button", { name: "Start the demo with Biscuit" }));
    const pending = await screen.findByRole("button", { name: "Setting up your sandbox" });
    expect(pending.props.accessibilityState).toMatchObject({ disabled: true });
    release();
    await waitFor(() => expect(r.getPathname()).toBe("/home"));
    expect(sessionCalls(inner)).toHaveLength(1);
    expect(JSON.parse((await AsyncStorage.getItem("session")) ?? "{}").token).toBe("fresh-token");
  });

  test("under 360 px wide the start button says Start the demo, so it stays on one line", async () => {
    jest.spyOn(Dimensions, "get").mockReturnValue({ width: 320, height: 700, scale: 1, fontScale: 1 });
    try {
      await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
      expect(await screen.findByRole("button", { name: "Start the demo" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Start the demo with Biscuit" })).toBeNull();
    } finally {
      jest.restoreAllMocks();
    }
  });

  test("Add your own dog instead lands on the add a dog page", async () => {
    const r = await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
    await fireEvent.press(await screen.findByRole("button", { name: "Add your own dog instead" }));
    await waitFor(() => expect(r.getPathname()).toBe("/dogs/new"));
  });

  test("a null persona dog goes to add a dog", async () => {
    const a = api({ "POST /api/v1/sessions": () => ({ ...created, persona_dog_id: null, persona_enrollment_id: null }) });
    const r = await renderScreen(routes, { initialUrl: "/", session: null, api: a });
    await fireEvent.press(await screen.findByRole("button", { name: "Start the demo with Biscuit" }));
    await waitFor(() => expect(r.getPathname()).toBe("/dogs/new"));
  });

  test("a 429 rate-limited shows its line and keeps the button usable", async () => {
    const a = api({ "POST /api/v1/sessions": () => problemResponse(429, "rate-limited") });
    const r = await renderScreen(routes, { initialUrl: "/", session: null, api: a });
    await fireEvent.press(await screen.findByRole("button", { name: "Start the demo with Biscuit" }));
    expect(
      await screen.findByText("Too many demo sessions from this network in the last hour. Try again later."),
    ).toBeTruthy();
    expect(r.getPathname()).toBe("/");
    expect(screen.getByRole("button", { name: "Start the demo with Biscuit" }).props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });

  test("another failure shows the error line with a retry", async () => {
    let n = 0;
    const a = api({
      "POST /api/v1/sessions": () => (n++ === 0 ? problemResponse(500, "internal-error") : created),
    });
    const r = await renderScreen(routes, { initialUrl: "/", session: null, api: a });
    await fireEvent.press(await screen.findByRole("button", { name: "Start the demo with Biscuit" }));
    expect(await screen.findByText("Something went wrong on our side. Try again.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(r.getPathname()).toBe("/home"));
  });

  test("a stored unexpired session offers to pick up and creates no session", async () => {
    const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
    await AsyncStorage.setItem("session", JSON.stringify(live));
    const a = api();
    const r = await renderScreen(routes, { initialUrl: "/", api: a });
    await fireEvent.press(await screen.findByRole("button", { name: "Pick up where you left off" }));
    await waitFor(() => expect(r.getPathname()).toBe("/home"));
    expect(sessionCalls(a)).toHaveLength(0);
  });

  test("an unusable server address shows the error and disables the start button", async () => {
    config.apiUrlError = "This build has no server address. Set EXPO_PUBLIC_API_URL and rebuild.";
    const a = fakeApi({});
    await renderScreen(routes, { initialUrl: "/", session: null, api: a });
    expect(await screen.findByText(config.apiUrlError)).toBeTruthy();
    const start = screen.getByRole("button", { name: "Start the demo with Biscuit" });
    expect(start.props.accessibilityState).toMatchObject({ disabled: true });
    expect(a.calls).toHaveLength(0);
  });

  test("an empty portfolio url hides the portfolio link", async () => {
    config.portfolioUrl = "";
    await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
    await screen.findByRole("link", { name: "Code on GitHub" });
    expect(screen.queryByRole("link", { name: "Sparsh Oza's portfolio" })).toBeNull();
  });

  test("a set portfolio url shows the portfolio link", async () => {
    config.portfolioUrl = "https://example.test/";
    await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
    expect(await screen.findByRole("link", { name: "Sparsh Oza's portfolio" })).toBeTruthy();
  });

  test("on a phone the note comes before the what you can try list, under the hero", async () => {
    await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
    await screen.findByText(NOTE);
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf(NOTE)).toBeGreaterThan(tree.indexOf("Start the demo with Biscuit"));
    expect(tree.indexOf(NOTE)).toBeLessThan(tree.indexOf("What you can try"));
  });

  test("the h1 matches the route title", async () => {
    await renderScreen(routes, { initialUrl: "/", session: null, api: api() });
    expect(await screen.findByRole("header", { name: ROUTE_TITLES["/"] })).toBeTruthy();
  });

  test("the session-ended line stays visible after a 401", async () => {
    function Probing() {
      const dogs = useDogs();
      return <Text>{dogs.isError ? "failed" : "loading"}</Text>;
    }
    const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
    const a = api({ "GET /api/v1/dogs": () => problemResponse(401, "session-expired") });
    await renderScreen({ ...routes, home: Probing }, { initialUrl: "/home", session: live, api: a });
    expect(await screen.findByText("Your demo session ended. Start a fresh one.")).toBeTruthy();
  });
});
