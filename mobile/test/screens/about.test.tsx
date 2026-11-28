import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { useEffect } from "react";
import { Text } from "react-native";
import About from "../../app/about";
import Index from "../../app/index";
import { fakeApi } from "../fakeApi";
import { biscuit, session } from "../fixtures";
import { renderScreen } from "../render";

const live = { ...session, expiresAt: "2099-01-01T12:00:00Z" };
const routes = { index: Index, about: About, home: () => <Text>Home page</Text> };

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("about", () => {
  test("states the data is synthetic and what the server checks and does not prove", async () => {
    await renderScreen(routes, { initialUrl: "/about", session: null });
    expect(await screen.findByRole("header", { name: "About this demo" })).toBeTruthy();
    expect(screen.getByText(/Every dog, walk and photo is invented/)).toBeTruthy();
    expect(screen.getByRole("header", { name: "What the server checks" })).toBeTruthy();
    expect(screen.getByRole("header", { name: "What it does not prove" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Code on GitHub" })).toBeTruthy();
  });

  test("shows when the session expires", async () => {
    await renderScreen(routes, { initialUrl: "/about", session: live });
    // US style like the rest of the app ("Nov 27 to Dec 3"), not day first.
    expect(await screen.findByText(/Your sandbox clears on [A-Z][a-z]{2} \d{1,2} at \d{1,2}:\d{2}\s?(AM|PM)/)).toBeTruthy();
  });

  test("Start a fresh sandbox asks first, then replaces the token", async () => {
    await AsyncStorage.setItem("session", JSON.stringify(live));
    const a = fakeApi({
      "POST /api/v1/sessions": () => ({
        token: "second-token",
        expires_at: "2099-02-01T00:00:00Z",
        persona_dog_id: biscuit.id,
        persona_enrollment_id: null,
      }),
    });
    const r = await renderScreen(routes, { initialUrl: "/about", session: live, api: a });
    await fireEvent.press(await screen.findByRole("button", { name: "Start a fresh sandbox" }));
    expect(await screen.findByText("This leaves your current dogs and runs behind.")).toBeTruthy();
    expect(a.calls).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Start a new sandbox" }));
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem("session")) ?? "{}").token).toBe("second-token"),
    );
    expect(a.calls.filter((c) => c.path === "/api/v1/sessions")).toHaveLength(1);
    await waitFor(() => expect(r.getPathname()).toBe("/home"));
  });

  test("a fresh sandbox unmounts the screens under About, so an old live run stops sending", async () => {
    const mounted = { live: false };
    function OldLive() {
      useEffect(() => {
        mounted.live = true;
        return () => {
          mounted.live = false;
        };
      }, []);
      return <Text>Old live run</Text>;
    }
    const a = fakeApi({
      "POST /api/v1/sessions": () => ({
        token: "second-token",
        expires_at: "2099-02-01T00:00:00Z",
        persona_dog_id: biscuit.id,
        persona_enrollment_id: null,
      }),
    });
    const r = await renderScreen(
      { ...routes, "runs/[runId]/live": OldLive },
      { initialUrl: "/runs/old/live", session: live, api: a },
    );
    expect(await screen.findByText("Old live run")).toBeTruthy();
    await act(async () => router.push("/about"));
    await fireEvent.press(await screen.findByRole("button", { name: "Start a fresh sandbox" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start a new sandbox" }));
    await waitFor(() => expect(r.getPathname()).toBe("/home"));
    expect(mounted.live).toBe(false);
  });
});
