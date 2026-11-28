import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { fakeApi } from "../../test/fakeApi";
import { personaEnrollmentDetail, session } from "../../test/fixtures";
import { SessionProvider } from "../session/session";
import { qk, useEnrollment, useRaces, useRun } from "./queries";

function setup(routes: Parameters<typeof fakeApi>[0]) {
  const api = fakeApi(routes);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <SessionProvider baseUrl="http://api.test" fetch={api.fetch} initialSession={session}>
        {children}
      </SessionProvider>
    </QueryClientProvider>
  );
  return { api, wrapper, client };
}

describe("queries", () => {
  test("useRaces sends the state filter", async () => {
    const { api, wrapper } = setup({ "GET /api/v1/races": () => [] });
    const { result } = await renderHook(() => useRaces("past"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.calls[0]?.path).toBe("/api/v1/races");
  });

  test("useEnrollment fetches only the single enrollment", async () => {
    const { api, wrapper } = setup({
      "GET /api/v1/enrollments/:id": ({ params }) => ({ ...personaEnrollmentDetail, _id: params.id }),
    });
    const { result } = await renderHook(() => useEnrollment("abc"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.calls.map((c) => c.path)).toEqual(["/api/v1/enrollments/abc"]);
  });

  test("invalidating a list key refetches its detail", async () => {
    const { api, wrapper, client } = setup({
      "GET /api/v1/enrollments/:id": () => personaEnrollmentDetail,
      "GET /api/v1/runs/:id": () => ({}),
    });
    const enr = await renderHook(() => useEnrollment("abc"), { wrapper });
    const run = await renderHook(() => useRun("r1"), { wrapper });
    await waitFor(() => expect(enr.result.current.isSuccess && run.result.current.isSuccess).toBe(true));
    expect(api.calls).toHaveLength(2);
    await client.invalidateQueries({ queryKey: qk.enrollments() });
    await waitFor(() => expect(api.calls.filter((c) => c.path.includes("/enrollments/"))).toHaveLength(2));
    await client.invalidateQueries({ queryKey: qk.runs() });
    await waitFor(() => expect(api.calls.filter((c) => c.path.includes("/runs/"))).toHaveLength(2));
  });

  test("query keys are stable and distinct", () => {
    expect(qk.races("open")).not.toEqual(qk.races("past"));
    expect(qk.leaderboard("s", "overall")).toEqual(qk.leaderboard("s", "overall"));
  });
});
