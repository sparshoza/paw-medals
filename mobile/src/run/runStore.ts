import type { GeoPoint } from "../domain/geo";
import { getJSON, removeKey, setJSON } from "../session/storage";
import type { TrackId } from "./tracks";

export type RunState = {
  raceSlug: string;
  dogId: string;
  startedAt: string;
  mode: "gps" | "replay";
  trackId: TrackId | null;
  /** Points the server has acknowledged (replay: fixture index; GPS: distinct acked points). */
  sentCount: number;
  /** GPS: every kept raw fix, sent and unsent. Replay leaves it empty. */
  points: GeoPoint[];
  /** GPS: raw fixes not yet acknowledged, oldest first. */
  queued: GeoPoint[];
  acceptedTotal: number;
  startSelfieDone: boolean;
  /** GPS: the raw first kept fix; demo re-anchoring always measures from it. */
  anchor?: { lat: number; lon: number } | null;
};

const key = (id: string) => `run:${id}`;

export function loadRun(id: string): Promise<RunState | null> {
  return getJSON<RunState>(key(id));
}

export function saveRun(id: string, s: RunState): Promise<void> {
  return setJSON(key(id), s);
}

export function clearRun(id: string): Promise<void> {
  return removeKey(key(id));
}

export function resumeHref(
  runId: string,
  status: "open" | "ranked" | "flagged",
  state: RunState | null,
): string {
  if (status !== "open") return `/runs/${runId}/result`;
  return state?.startSelfieDone ? `/runs/${runId}/live` : `/runs/${runId}/selfie?kind=start`;
}
