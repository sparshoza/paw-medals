import type { Api } from "../api/client";
import { asProblem, unwrap, type Problem } from "../api/problem";
import type { GeoPoint } from "../domain/geo";

const BACKOFF_MS = [2000, 4000, 8000];
const STEADY_MS = 15000;

/** Delay before retry number `attempt` (1-based): 2, 4, 8 s, then every 15 s. */
export function retryDelayMs(attempt: number): number {
  return BACKOFF_MS[attempt - 1] ?? STEADY_MS;
}

/** Raw points waiting for the server, oldest first. Points leave only when acknowledged. */
export class PointQueue {
  private items: GeoPoint[];

  constructor(saved: GeoPoint[] = []) {
    this.items = saved.slice();
  }

  push(p: GeoPoint[]): void {
    this.items.push(...p);
  }

  peek(max: number): GeoPoint[] {
    return this.items.slice(0, max);
  }

  ack(n: number): void {
    this.items.splice(0, n);
  }

  dropBefore(iso: string): void {
    const cutoff = Date.parse(iso);
    this.items = this.items.filter((p) => Date.parse(p.t) >= cutoff);
  }

  get size(): number {
    return this.items.length;
  }

  all(): GeoPoint[] {
    return this.items.slice();
  }
}

/** The server's cap per request (`MAX_POINTS_PER_REQUEST`). */
export const MAX_BATCH = 5000;

/**
 * What a failed points request means for the engine. `retry` backs off; every other outcome
 * stops sending at once (no retry loop). `outOfWindow` is decided by the caller.
 */
export type SendOutcome = "retry" | "ended" | "closed" | "limit" | "full" | "outOfWindow" | "error";

export function sendOutcome(p: Problem): SendOutcome {
  if (p.status === 401) return "ended";
  if (p.type === "run-closed") return "closed";
  if (p.type === "sandbox-limit") return "limit";
  if (p.type === "too-many-points") return "full";
  if (p.type === "out-of-window") return "outOfWindow";
  if (p.status === 0 || p.status === 429 || p.status >= 500) return "retry";
  return "error";
}

export type SendResult = { ok: true; accepted: number } | { ok: false; problem: Problem };

export async function postPoints(api: Api, runId: string, points: GeoPoint[]): Promise<SendResult> {
  try {
    const r = await api.POST("/api/v1/runs/{run_id}/points", {
      params: { path: { run_id: runId } },
      body: { points },
    });
    return { ok: true, accepted: unwrap(r).accepted };
  } catch (e) {
    return { ok: false, problem: asProblem(e) };
  }
}
