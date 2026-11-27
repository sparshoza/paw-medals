import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";
import { fakeApi, problemResponse } from "../../test/fakeApi";
import { session as fixtureSession } from "../../test/fixtures";
import { useApi } from "./session";
import { SessionProvider, useSession, type SessionApi } from "./session";
import type { Api } from "../api/client";

const mockReplace = jest.fn();
const mockDismissAll = jest.fn();
const mockCanDismiss = jest.fn(() => false);
jest.mock("expo-router", () => ({
  router: {
    replace: (...a: unknown[]) => mockReplace(...a),
    dismissAll: () => mockDismissAll(),
    canDismiss: () => mockCanDismiss(),
  },
}));

let latest: SessionApi;
let latestApi: Api;
function latestApiRef(a: Api) {
  latestApi = a;
}
function Probe() {
  const current = useSession();
  latestApiRef(useApi());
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
  mockReplace.mockReset();
  mockDismissAll.mockReset();
  mockCanDismiss.mockReturnValue(false);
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

  test("a late 401 sent with an old token does not end a fresh session", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const fake = fakeApi({
      "GET /api/v1/dogs": () => problemResponse(401, "session-expired"),
      "POST /api/v1/sessions": sessionRoute,
    });
    const gated = (async (...a: Parameters<typeof fetch>) => {
      const req = a[0] as Request;
      if (req.method === "GET") await gate;
      return fake.fetch(...a);
    }) as typeof fetch;
    await AsyncStorage.clear();
    await render(
      <SessionProvider
        baseUrl="http://api.test"
        fetch={gated}
        initialSession={{ ...fixtureSession, token: "old-token" }}
      >
        <Probe />
      </SessionProvider>,
    );
    await screen.findByText(/^ready:old-token/);
    const pending = latestApi.GET("/api/v1/dogs");
    await act(async () => {
      await latest.start();
    });
    await screen.findByText("ready:fresh-token:dog-1:live");
    release();
    await act(async () => {
      await pending;
    });
    expect(screen.getByText("ready:fresh-token:dog-1:live")).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("start clears stale run keys", async () => {
    await AsyncStorage.setItem("run:old", "{}");
    await mount({ "POST /api/v1/sessions": sessionRoute });
    await screen.findByText(/^ready/);
    await act(async () => {
      await latest.start();
    });
    expect(await AsyncStorage.getItem("run:old")).toBeNull();
  });

  test.each([
    ["stored", "dog-2", "setItem"],
    ["cleared", null, "removeItem"],
  ] as const)("a storage failure when the active dog is %s raises no unhandled rejection", async (_label, id, method) => {
    await mount();
    await screen.findByText(/^ready/);
    const seen: unknown[] = [];
    const onUnhandled = (reason: unknown) => seen.push(reason);
    process.on("unhandledRejection", onUnhandled);
    try {
      jest.spyOn(AsyncStorage, method).mockRejectedValueOnce(new Error("disk"));
      await act(async () => {
        latest.setActiveDogId(id);
      });
      // Unhandled rejections are reported after the microtask queue drains.
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      expect(seen).toEqual([]);
      expect(latest.activeDogId).toBe(id);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  test("ending unmounts every stacked screen before going to /, so none keeps sending", async () => {
    await mount();
    await screen.findByText(/^ready/);
    mockCanDismiss.mockReturnValue(true);
    const order: string[] = [];
    mockDismissAll.mockImplementation(() => order.push("dismissAll"));
    mockReplace.mockImplementation((href: string) => order.push(`replace ${href}`));
    await act(async () => {
      latest.end("expired");
    });
    expect(order).toEqual(["dismissAll", "replace /"]);
  });

  test("a storage failure while ending does not escape", async () => {
    await mount();
    await screen.findByText(/^ready/);
    jest.spyOn(AsyncStorage, "getAllKeys").mockRejectedValueOnce(new Error("disk"));
    await act(async () => {
      latest.end("expired");
    });
    await screen.findByText(/expired$/);
  });
});
