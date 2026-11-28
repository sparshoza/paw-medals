import type { Api } from "../api/client";
import type { Problem } from "../api/problem";
import { reanchor } from "../domain/geo";
import { MAX_BATCH, postPoints, sendOutcome, type SendOutcome } from "./queue";
import { loadRun, saveRun } from "./runStore";

export type SendStoredResult =
  | { ok: true }
  | { ok: false; outcome: SendOutcome; problem: Problem; left: number };

/**
 * Sends the GPS points a run still has queued on this device, oldest first, the way the live
 * engine would: in demo mode each batch is re-anchored against the stored anchor. Called before
 * a finish so the server never judges a run without its last points. Each acknowledged batch is
 * saved at once, so a retry resumes where it stopped.
 */
export async function sendStoredPoints(api: Api, runId: string, demoMode: boolean): Promise<SendStoredResult> {
  const state = await loadRun(runId);
  if (!state || state.queued.length === 0) return { ok: true };
  const first = state.points[0] ?? state.queued[0]!;
  const anchor = state.anchor ?? { lat: first.lat, lon: first.lon };
  const startMs = Date.parse(state.startedAt);
  let queued = state.queued.slice();
  let sentCount = state.sentCount;
  let droppedEarly = false;

  while (queued.length > 0) {
    const batch = queued.slice(0, MAX_BATCH);
    const result = await postPoints(api, runId, demoMode ? reanchor(batch, anchor) : batch);
    if (result.ok) {
      queued = queued.slice(batch.length);
      sentCount += batch.length;
      await saveRun(runId, { ...state, queued, sentCount, acceptedTotal: sentCount }).catch(() => {});
      continue;
    }
    const outcome = sendOutcome(result.problem);
    const early = queued.filter((p) => Date.parse(p.t) < startMs).length;
    if (outcome === "outOfWindow" && !droppedEarly && early > 0) {
      // Points from before `started_at` sink the whole batch: drop them and send once more.
      droppedEarly = true;
      queued = queued.filter((p) => Date.parse(p.t) >= startMs);
      continue;
    }
    return { ok: false, outcome, problem: result.problem, left: queued.length };
  }
  return { ok: true };
}
