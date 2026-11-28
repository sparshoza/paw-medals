import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { UseQueryResult } from "@tanstack/react-query";
import { Text } from "react-native";
import { ApiError } from "../api/problem";
import { QueryState } from "./QueryState";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));

function q(over: Partial<UseQueryResult<unknown>>): UseQueryResult<unknown> {
  return {
    isPending: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    data: "x",
    ...over,
  } as unknown as UseQueryResult<unknown>;
}

const placeholder = <Text>placeholder block</Text>;
const WAKING = "Waking the server. Free hosting naps between visits.";

describe("QueryState", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPush.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  test("loading shows the placeholder at once and the waking line after 3 seconds", async () => {
    await render(
      <QueryState query={q({ isPending: true, data: undefined })} ground="light" placeholder={placeholder}>
        <Text>content</Text>
      </QueryState>,
    );
    expect(screen.getByText("placeholder block")).toBeTruthy();
    expect(screen.queryByText("content")).toBeNull();
    expect(screen.queryByText(WAKING)).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(2999);
    });
    expect(screen.queryByText(WAKING)).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.getByText(WAKING)).toBeTruthy();
    expect(screen.getByText("placeholder block")).toBeTruthy();
  });

  test("success renders the children", async () => {
    await render(
      <QueryState query={q({})} ground="light" placeholder={placeholder}>
        <Text>content</Text>
      </QueryState>,
    );
    expect(screen.getByText("content")).toBeTruthy();
  });

  test("a sandbox-limit error shows its line and a way to a fresh sandbox", async () => {
    const error = new ApiError({ type: "sandbox-limit", title: "x", status: 429, detail: "" });
    await render(
      <QueryState query={q({ isError: true, error, data: undefined })} ground="light" placeholder={placeholder}>
        <Text>content</Text>
      </QueryState>,
    );
    expect(
      screen.getByText("This demo session has used all its changes. Start a fresh one."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start a fresh sandbox" }));
    expect(mockPush).toHaveBeenCalledWith("/about");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  test("another error shows the card and Try again calls refetch", async () => {
    const refetch = jest.fn();
    const error = new ApiError({ type: "internal-error", title: "x", status: 500, detail: "" });
    await render(
      <QueryState
        query={q({ isError: true, error, refetch, data: undefined })}
        ground="navy"
        placeholder={placeholder}
      >
        <Text>content</Text>
      </QueryState>,
    );
    expect(screen.getByText("Something went wrong on our side. Try again.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  test("a thrown non-ApiError reads as a network failure", async () => {
    await render(
      <QueryState
        query={q({ isError: true, error: new TypeError("Failed to fetch"), data: undefined })}
        ground="light"
        placeholder={placeholder}
      >
        <Text>content</Text>
      </QueryState>,
    );
    expect(screen.getByText("Something went wrong on our side. Try again.")).toBeTruthy();
  });
});
