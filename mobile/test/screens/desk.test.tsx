import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import Desk from "../../app/desk";
import type { components } from "../../src/api/schema";
import { fakeApi, problemResponse } from "../fakeApi";
import { session } from "../fixtures";
import { renderScreen } from "../render";

type Flagged = components["schemas"]["FlaggedRunOut"];
type Fulfilment = components["schemas"]["FulfilmentOut"];

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "(tabs)/_layout": require("../../app/(tabs)/_layout").default,
  "(tabs)/home": () => <Text>Home page</Text>,
  "(tabs)/race": () => <Text>Race page</Text>,
  "(tabs)/dog": () => <Text>Dog page</Text>,
  index: () => <Text>Landing</Text>,
  desk: Desk,
};

const held: Flagged = {
  id: "77777777-7777-4777-8777-777777777777",
  dog_name: "Biscuit",
  race_title: "Dog 5K, Nov 27 to Dec 3",
  status: "flagged",
  elapsed_s: 1385,
  flags: ["teleport"],
};

const order: Fulfilment = {
  kind: "enrollment",
  id: "88888888-8888-4888-8888-888888888888",
  dog_name: "Pretzel",
  title: "50 Mile Challenge",
  items: ["medal", "collar-charm", "framed-print"],
  shipped_at: null,
};

const NO_HELD = "No runs are held. Try the track that skips ahead 140 m to see one land here.";

function api(
  over: {
    flagged?: Flagged[];
    orders?: Fulfilment[];
    decision?: () => unknown;
    shipped?: () => unknown;
  } = {},
) {
  let flagged = over.flagged ?? [held];
  let orders = over.orders ?? [order];
  return fakeApi({
    "GET /api/v1/admin/flagged-runs": () => flagged,
    "GET /api/v1/admin/fulfilment": () => orders,
    "GET /api/v1/runs": () => [],
    "GET /api/v1/races/:slug/leaderboard": () => ({ entries: [] }),
    "POST /api/v1/admin/runs/:id/decision": () => {
      if (over.decision) return over.decision();
      flagged = [];
      return held;
    },
    "POST /api/v1/admin/fulfilment/:id/shipped": () => {
      if (over.shipped) return over.shipped();
      orders = [];
      return { ...order, shipped_at: "2026-11-28T12:00:00Z" };
    },
  });
}

async function open(fake = api()) {
  return renderScreen(routes, { initialUrl: "/desk", api: fake, session: live });
}

let invalidated: unknown[][] = [];

beforeEach(async () => {
  await AsyncStorage.clear();
  invalidated = [];
  const original = QueryClient.prototype.invalidateQueries;
  jest.spyOn(QueryClient.prototype, "invalidateQueries").mockImplementation(function (
    this: QueryClient,
    ...args: Parameters<QueryClient["invalidateQueries"]>
  ) {
    invalidated.push([...((args[0]?.queryKey as unknown[] | undefined) ?? [])]);
    return original.apply(this, args);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

const keys = () => invalidated.map((k) => k[0]);
const gets = (fake: ReturnType<typeof api>, path: string) =>
  fake.calls.filter((c) => c.method === "GET" && c.path === path).length;

describe("Review desk", () => {
  test("says it only sees the sandbox and that nothing really ships", async () => {
    await open();
    expect(await screen.findByText("This desk only sees your sandbox.")).toBeOnTheScreen();
    expect(screen.getByText(/nothing is really posted/i)).toBeOnTheScreen();
  });

  test("a held run shows dog, race, time and flags in words", async () => {
    await open();
    expect(await screen.findByText("Biscuit")).toBeOnTheScreen();
    expect(screen.getByText("Dog 5K, Nov 27 to Dec 3")).toBeOnTheScreen();
    expect(screen.getByText("23:05")).toBeOnTheScreen();
    expect(
      screen.getByText("The track jumps further in a few seconds than anyone can run."),
    ).toBeOnTheScreen();
  });

  test("Count this run posts approve true and refreshes", async () => {
    const fake = api();
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Count this run" }));
    await waitFor(() =>
      expect(fake.calls.find((c) => c.path.endsWith("/decision"))?.body).toEqual({ approve: true }),
    );
    expect(await screen.findByText(NO_HELD)).toBeOnTheScreen();
    expect(keys()).toEqual(expect.arrayContaining(["flagged-runs", "runs", "leaderboard", "fulfilment"]));
  });

  test("Leave it out asks first, then posts approve false", async () => {
    const fake = api();
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Leave it out" }));
    expect(fake.calls.some((c) => c.path.endsWith("/decision"))).toBe(false);
    expect(await screen.findByText(/This cannot be undone./)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Yes, leave it out" }));
    await waitFor(() =>
      expect(fake.calls.find((c) => c.path.endsWith("/decision"))?.body).toEqual({ approve: false }),
    );
    expect(await screen.findByText(NO_HELD)).toBeOnTheScreen();
    expect(keys()).toEqual(expect.arrayContaining(["flagged-runs", "runs", "leaderboard", "fulfilment"]));
  });

  test("a run that was already left out shows Left out and no buttons", async () => {
    await open(api({ flagged: [{ ...held, flags: ["teleport", "rejected"] }] }));
    expect(await screen.findByText("Left out")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Count this run" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Leave it out" })).toBeNull();
  });

  test("a decision conflict refreshes the same keys and shows the server detail", async () => {
    const fake = api({
      decision: () => problemResponse(409, "not-flagged", "Only flagged runs can be decided."),
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Count this run" }));
    expect(await screen.findByText("Only flagged runs can be decided.")).toBeOnTheScreen();
    expect(keys()).toEqual(expect.arrayContaining(["flagged-runs", "runs", "leaderboard", "fulfilment"]));
    await waitFor(() => expect(gets(fake, "/api/v1/admin/flagged-runs")).toBe(2));
    // The list still holds the run, so the message stays.
    expect(screen.getByText("Only flagged runs can be decided.")).toBeOnTheScreen();
  });

  test("the conflict message goes once the refreshed list no longer holds the run", async () => {
    let list: Flagged[] = [held];
    const fake = fakeApi({
      "GET /api/v1/admin/flagged-runs": () => list,
      "GET /api/v1/admin/fulfilment": () => [],
      "GET /api/v1/runs": () => [],
      "POST /api/v1/admin/runs/:id/decision": () => {
        list = [];
        return problemResponse(409, "not-flagged", "Only flagged runs can be decided.");
      },
    });
    await open(fake);
    await fireEvent.press(await screen.findByRole("button", { name: "Count this run" }));
    expect(await screen.findByText(NO_HELD)).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByText("Only flagged runs can be decided.")).toBeNull());
  });

  test("a shipped row never flips back to Mark as shipped while the refetch is out, past the linger", async () => {
    const inner = api();
    let fulfilmentReads = 0;
    // The second read of the list (the refresh after shipping) is slow: 2.4 s, longer than the linger.
    const slow = {
      calls: inner.calls,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname === "/api/v1/admin/fulfilment") {
          fulfilmentReads += 1;
          if (fulfilmentReads === 2) await new Promise((r) => setTimeout(r, 2400));
        }
        return inner.fetch(input, init);
      }) as typeof fetch,
    };
    await open(slow);
    await fireEvent.press(await screen.findByRole("button", { name: "Mark as shipped" }));
    expect(await screen.findByText("Shipped")).toBeOnTheScreen();
    await waitFor(() => expect(fulfilmentReads).toBe(2));
    const until = Date.now() + 1900; // past SHIPPED_LINGER_MS (1500) with the refetch still out
    while (Date.now() < until) {
      expect(screen.queryByRole("button", { name: "Mark as shipped" })).toBeNull();
      expect(screen.getByText("Shipped")).toBeOnTheScreen();
      // Timers are faked in this suite, so move the clock and let effects settle.
      await act(async () => {
        jest.advanceTimersByTime(100);
      });
    }
    expect(
      await screen.findByText("Nothing to ship yet. Finishers show up here.", {}, { timeout: 5000 }),
    ).toBeOnTheScreen();
  }, 20000);

  test("Mark as shipped posts, shows Shipped, then the row leaves", async () => {
    const fake = api();
    await open(fake);
    expect(await screen.findByText("Pretzel")).toBeOnTheScreen();
    expect(screen.getByText("Finisher medal, Collar charm, Framed finish photo")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Mark as shipped" }));
    expect(await screen.findByText("Shipped")).toBeOnTheScreen();
    expect(fake.calls.some((c) => c.method === "POST" && c.path.endsWith("/shipped"))).toBe(true);
    expect(
      await screen.findByText("Nothing to ship yet. Finishers show up here.", {}, { timeout: 4000 }),
    ).toBeOnTheScreen();
  });

  test("already-shipped refreshes and shows the server detail", async () => {
    await open(
      api({ shipped: () => problemResponse(409, "already-shipped", "This order has shipped.") }),
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Mark as shipped" }));
    expect(await screen.findByText("This order has shipped.")).toBeOnTheScreen();
  });

  test("empty states use the brief lines", async () => {
    await open(api({ flagged: [], orders: [] }));
    expect(await screen.findByText(NO_HELD)).toBeOnTheScreen();
    expect(screen.getByText("Nothing to ship yet. Finishers show up here.")).toBeOnTheScreen();
  });
});
