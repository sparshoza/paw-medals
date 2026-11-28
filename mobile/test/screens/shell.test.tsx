import AsyncStorage from "@react-native-async-storage/async-storage";
import { screen, waitFor } from "@testing-library/react-native";
import { testRouter } from "expo-router/testing-library";
import { AccessibilityInfo, Text } from "react-native";
import Index from "../../app/index";
import TabsLayout from "../../app/(tabs)/_layout";
import Dog from "../../app/(tabs)/dog";
import About from "../../app/about";
import { useDogs } from "../../src/api/queries";
import { fakeApi, problemResponse } from "../fakeApi";
import { session } from "../fixtures";
import { renderScreen } from "../render";
import { ownerProp } from "../webProps";

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const base = {
  index: Index,
  about: About,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": Dog,
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("app shell", () => {
  test("with no session a guarded url ends on the landing", async () => {
    const r = await renderScreen(base, { initialUrl: "/home", session: null });
    await waitFor(() => expect(r.getPathname()).toBe("/"));
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  test("a session found only in storage keeps the guarded url (the guard waits for ready)", async () => {
    await AsyncStorage.setItem("session", JSON.stringify(live));
    const r = await renderScreen(base, { initialUrl: "/race" });
    await waitFor(() => expect(screen.getAllByRole("tab")).toHaveLength(3));
    expect(r.getPathname()).toBe("/race");
  });

  test("a reload with a stored session sends its very first requests with the token", async () => {
    await AsyncStorage.setItem("session", JSON.stringify(live));
    function Probing() {
      const dogs = useDogs();
      return <Text>{dogs.isSuccess ? "dogs loaded" : "loading"}</Text>;
    }
    const api = fakeApi({ "GET /api/v1/dogs": () => [] });
    await renderScreen({ ...base, "(tabs)/home": Probing }, { initialUrl: "/home", api });
    await screen.findByText("dogs loaded");
    const dogCalls = api.calls.filter((c) => c.path === "/api/v1/dogs");
    expect(dogCalls.length).toBeGreaterThan(0);
    expect(dogCalls.map((c) => c.headers["authorization"])).toEqual(dogCalls.map(() => `Bearer ${live.token}`));
  });

  test("with a session it shows the Home, Race and Dog tabs", async () => {
    await renderScreen(base, { initialUrl: "/home", session: live });
    const tabs = await screen.findAllByRole("tab");
    expect(tabs.map((t) => t.props.accessibilityLabel ?? "")).toEqual(["Home", "Race", "Dog"]);
    expect(tabs[0]?.props.accessibilityState).toMatchObject({ selected: true });
    expect(tabs[1]?.props.accessibilityState).toMatchObject({ selected: false });
    expect(tabs.map((t) => ownerProp(t, "aria-selected"))).toEqual([true, false, false]);
  });

  test("a 401 session-expired lands on the landing with the ended line", async () => {
    function Probing() {
      const dogs = useDogs();
      return <Text>{dogs.isError ? "failed" : "loading"}</Text>;
    }
    const api = fakeApi({ "GET /api/v1/dogs": () => problemResponse(401, "session-expired") });
    const r = await renderScreen(
      { ...base, "(tabs)/home": Probing },
      { initialUrl: "/home", session: live, api },
    );
    await screen.findByText("Your demo session ended. Start a fresh one.");
    expect(r.getPathname()).toBe("/");
    expect(await AsyncStorage.getItem("session")).toBeNull();
  });

  test("a route change announces the screen title on native", async () => {
    const spy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    await renderScreen(base, { initialUrl: "/home", session: live });
    await screen.findAllByRole("tab");
    spy.mockClear();
    await testRouter.navigate("/race");
    await waitFor(() => expect(spy).toHaveBeenCalledWith("Race"));
    spy.mockRestore();
  });

  test("the About page is reachable without a session", async () => {
    const r = await renderScreen(base, { initialUrl: "/about", session: null });
    expect(await screen.findByRole("header", { name: "About this demo" })).toBeTruthy();
    expect(r.getPathname()).toBe("/about");
  });
});
