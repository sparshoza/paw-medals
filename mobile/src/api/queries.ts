import { useQueries, useQuery } from "@tanstack/react-query";
import type { Api } from "./client";
import { useApi, useSession } from "../session/session";
import type { paths } from "./schema";
import { unwrap } from "./problem";

type LeaderboardQuery = NonNullable<
  paths["/api/v1/races/{slug}/leaderboard"]["get"]["parameters"]["query"]
>;
export type Board = NonNullable<LeaderboardQuery["board"]>;

/** Query keys; a detail nests under its list key so invalidating the list refreshes both. The cache is cleared whenever the session changes, so keys carry no token. */
export const qk = {
  dogs: () => ["dogs"] as const,
  challenges: () => ["challenges"] as const,
  enrollments: () => ["enrollments"] as const,
  enrollment: (id: string) => ["enrollments", id] as const,
  races: (state: "open" | "past") => ["races", state] as const,
  runs: () => ["runs"] as const,
  run: (id: string) => ["runs", id] as const,
  /** Every board of every race: what a finish or a review changes. */
  leaderboards: () => ["leaderboard"] as const,
  leaderboard: (slug: string, board: Board) => ["leaderboard", slug, board] as const,
  flaggedRuns: () => ["flagged-runs"] as const,
  fulfilment: () => ["fulfilment"] as const,
};

/** Reads wait for a session: with none, the guard is already sending the visitor to `/`. */
function useEnabled(): boolean {
  return useSession().session !== null;
}

export function useDogs() {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.dogs(),
    enabled,
    queryFn: async () => unwrap(await api.GET("/api/v1/dogs")),
  });
}

export function useChallenges() {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.challenges(),
    enabled,
    queryFn: async () => unwrap(await api.GET("/api/v1/challenges")),
  });
}

/** The list carries each enrollment's id, dog_id and title; the single read does not. */
export function useEnrollments() {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.enrollments(),
    enabled,
    queryFn: async () => unwrap(await api.GET("/api/v1/enrollments")),
  });
}

/** Refetches progress only; take identity (id, dog_id, title) from `useEnrollments`. */
export function useEnrollment(id: string) {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.enrollment(id),
    enabled,
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/enrollments/{enrollment_id}", {
          params: { path: { enrollment_id: id } },
        }),
      ),
  });
}

export function useRaces(state: "open" | "past") {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.races(state),
    enabled,
    queryFn: async () => unwrap(await api.GET("/api/v1/races", { params: { query: { state } } })),
  });
}

/** The runs list, shared by `useRuns` and imperative reads (`fetchQuery`) so both hit one cache entry. */
export function runsQuery(api: Api) {
  return {
    queryKey: qk.runs(),
    queryFn: async () => unwrap(await api.GET("/api/v1/runs")),
  };
}

export function useRuns() {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({ ...runsQuery(api), enabled });
}

export function useRun(id: string) {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.run(id),
    enabled,
    queryFn: async () =>
      unwrap(await api.GET("/api/v1/runs/{run_id}", { params: { path: { run_id: id } } })),
  });
}

/** `wanted` lets a caller hold the read back (for example a standing that only a ranked run needs). */
export function useLeaderboard(slug: string, board: Board, wanted = true) {
  const api = useApi();
  const enabled = useEnabled() && wanted;
  return useQuery({
    queryKey: qk.leaderboard(slug, board),
    enabled,
    queryFn: async () =>
      unwrap(
        await api.GET("/api/v1/races/{slug}/leaderboard", {
          params: { path: { slug }, query: { board } },
        }),
      ),
  });
}

/** One read per slug, sharing the keys of `useLeaderboard`, so a board is fetched once however many readers ask. */
export function useLeaderboards(slugs: string[], board: Board) {
  const api = useApi();
  const enabled = useEnabled();
  return useQueries({
    queries: slugs.map((slug) => ({
      queryKey: qk.leaderboard(slug, board),
      enabled,
      queryFn: async () =>
        unwrap(
          await api.GET("/api/v1/races/{slug}/leaderboard", {
            params: { path: { slug }, query: { board } },
          }),
        ),
    })),
  });
}

export function useFlaggedRuns() {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.flaggedRuns(),
    enabled,
    queryFn: async () => unwrap(await api.GET("/api/v1/admin/flagged-runs")),
  });
}

export function useFulfilment() {
  const api = useApi();
  const enabled = useEnabled();
  return useQuery({
    queryKey: qk.fulfilment(),
    enabled,
    queryFn: async () => unwrap(await api.GET("/api/v1/admin/fulfilment")),
  });
}
