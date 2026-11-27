import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";
import { fakeApi } from "../../test/fakeApi";
import { session as fixtureSession } from "../../test/fixtures";
import { SessionProvider, useSession, type SessionApi } from "./session";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ router: { replace: (...a: unknown[]) => mockReplace(...a) } }));

let latest: SessionApi;
function Probe() {
  const current = useSession();
  useEffect(() => {
    latest = current;
  });
  return (
    <Text>
      {current.ready ? "ready" : "loading"}:{current.session?.token ?? "none"}:{current.activeDogId ?? "nodog"}:
      {current.endedReason ?? "live"}
    </Text>
  );
}

const sessionRoute = () => ({
  token: "fresh-token",
  expires_at: "2099-01-01T00:00:00Z",
  persona_dog_id: "dog-1",
  persona_enrollment_id: "enr-1",
});

beforeEach(async () => {
  mockReplace.mockClear();
  await AsyncStorage.clear();
});

async function mount(routes: Parameters<typeof fakeApi>[0] = {}) {
  const api = fakeApi(routes);
  await render(
    <SessionProvider baseUrl="http://api.test" fetch={api.fetch}>
      <Probe />
    </SessionProvider>,
  );
  return api;
}

describe("SessionProvider", () => {
  test("start stores the token and sets the active dog to the persona dog", async () => {
    const api = await mount({ "POST /api/v1/sessions": sessionRoute });
    await screen.findByText("ready:none:nodog:live");
    await act(async () => {
      await latest.start();
    });
    await screen.findByText("ready:fresh-token:dog-1:live");
    expect(api.calls[0]?.path).toBe("/api/v1/sessions");
    expect(JSON.parse((await AsyncStorage.getItem("session")) ?? "null")).toMatchObject({
      token: "fresh-token",
      personaDogId: "dog-1",
      personaEnrollmentId: "enr-1",
    });
    expect(JSON.parse((await AsyncStorage.getItem("activeDog")) ?? "null")).toBe("dog-1");
  });

  test("a stored session loads, and an expired one is discarded", async () => {
    await AsyncStorage.setItem(
      "session",
      JSON.stringify({ ...fixtureSession, expiresAt: "2099-01-01T00:00:00Z" }),
    );
    const { unmount } = await render(
      <SessionProvider baseUrl="http://api.test" fetch={fakeApi({}).fetch}>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText(/^ready:test-token/);
    await unmount();

    await AsyncStorage.setItem(
      "session",
      JSON.stringify({ ...fixtureSession, expiresAt: "2020-01-01T00:00:00Z" }),
    );
    await render(
      <SessionProvider baseUrl="http://api.test" fetch={fakeApi({}).fetch}>
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText("ready:none:nodog:live");
    expect(await AsyncStorage.getItem("session")).toBeNull();
  });

  test("end expired clears the token, the active dog and every run key, then goes to /", async () => {
    await AsyncStorage.setItem(
      "session",
      JSON.stringify({ ...fixtureSession, expiresAt: "2099-01-01T00:00:00Z" }),
    );
    await AsyncStorage.setItem("activeDog", JSON.stringify("dog-1"));
    await AsyncStorage.setItem("run:abc", JSON.stringify({ sentCount: 3 }));
    await AsyncStorage.setItem("other", JSON.stringify(1));
    await mount();
    await screen.findByText(/^ready:test-token:dog-1/);
    await act(async () => {
      latest.end("expired");
    });
    await screen.findByText("ready:none:nodog:expired");
    expect(await AsyncStorage.getItem("session")).toBeNull();
    expect(await AsyncStorage.getItem("activeDog")).toBeNull();
    expect(await AsyncStorage.getItem("run:abc")).toBeNull();
    expect(await AsyncStorage.getItem("other")).not.toBeNull();
    expect(mockReplace).toHaveBeenCalledWith("/");
  });

  test("setActiveDogId stores the choice", async () => {
    await mount();
    await screen.findByText(/^ready/);
    await act(async () => {
      latest.setActiveDogId("dog-2");
    });
    await screen.findByText(/dog-2/);
    expect(JSON.parse((await AsyncStorage.getItem("activeDog")) ?? "null")).toBe("dog-2");
  });

  test("starting a fresh session clears the ended line", async () => {
    await mount({ "POST /api/v1/sessions": sessionRoute });
    await screen.findByText(/^ready/);
    await act(async () => {
      latest.end("expired");
    });
    await screen.findByText(/expired$/);
    await act(async () => {
      await latest.start();
    });
    await screen.findByText("ready:fresh-token:dog-1:live");
  });
});
