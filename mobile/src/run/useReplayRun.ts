import { useEffect, useMemo, useRef, useState } from "react";
import type { Api } from "../api/client";
import { problemMessage } from "../api/messages";
import { trackDistanceM, type GeoPoint } from "../domain/geo";
import { MAX_BATCH, postPoints, retryDelayMs, sendOutcome } from "./queue";
import { rebase, REPLAY_BATCH, REPLAY_INTERVAL_MS, replayBase } from "./replay";
import { saveRun, type RunState } from "./runStore";
import { TRACKS } from "./tracks";

export type ReplayStatus = "sending" | "done" | "closed" | "limit" | "ended" | "full" | "error";

type Snapshot = {
  drawnCount: number;
  sentCount: number;
  status: ReplayStatus;
  message: string | null;
  /** True while a failed batch waits to be sent again. */
  retrying: boolean;
  /** Size of the batch being retried; 0 when not retrying. */
  pendingCount: number;
};

const DRAW_TICK_MS = 250;
const DRAW_STEPS = REPLAY_INTERVAL_MS / DRAW_TICK_MS;

/**
 * Replays a fixture track through the real points endpoint: one request in flight at a time,
 * 50 points every 2.5 s, timestamps rebased after `started_at` (so the server measures the
 * recorded pace), and `sentCount` stored after each acknowledged batch so a reload resumes
 * from the next unsent point with identical timestamps.
 *
 * By design the rebased timestamps run up to about 35 minutes ahead of the server clock (the
 * recorded track is replayed about 75 times faster than it was walked). The client does not
 * clamp them: it relies only on the server's window check (every `t` at or after `started_at`
 * and no later than `window_end` plus 2 h), which a track under 2 h started inside the race
 * window always meets.
 */
class ReplayEngine {
  private sent: number;
  private drawn: number;
  private drawTarget: number;
  private status: ReplayStatus = "sending";
  private message: string | null = null;
  private skip = false;
  private inFlight = false;
  private disposed = false;
  private attempt = 0;
  private pendingCount = 0;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private drawTimer: ReturnType<typeof setInterval> | null = null;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly runId: string,
    private readonly state: RunState,
    private readonly api: Api,
    readonly track: GeoPoint[],
    private readonly onChange: (s: Snapshot) => void,
  ) {
    this.sent = Math.min(Math.max(0, state.sentCount), this.track.length);
    this.drawn = this.sent;
    this.drawTarget = this.sent;
  }

  snapshot(): Snapshot {
    const retrying = this.attempt > 0 && this.status === "sending";
    return {
      drawnCount: this.drawn,
      sentCount: this.sent,
      status: this.status,
      message: this.message,
      retrying,
      pendingCount: retrying ? this.pendingCount : 0,
    };
  }

  start(): void {
    // Deferred so a mount that is torn down at once (strict mode) never sends.
    this.schedule(0);
  }

  dispose(): void {
    this.disposed = true;
    if (this.sendTimer) clearTimeout(this.sendTimer);
    if (this.drawTimer) clearInterval(this.drawTimer);
    this.sendTimer = null;
    this.drawTimer = null;
  }

  skipToFinish(): void {
    if (this.skip || this.status !== "sending") return;
    this.skip = true;
    // Waiting between batches: send the rest now. In flight or backing off: the next send
    // picks up the rest from the updated sentCount.
    if (!this.inFlight && this.sendTimer && this.attempt === 0) this.schedule(0);
  }

  private emit(): void {
    if (!this.disposed) this.onChange(this.snapshot());
  }

  private schedule(ms: number): void {
    if (this.sendTimer) clearTimeout(this.sendTimer);
    this.sendTimer = setTimeout(() => {
      this.sendTimer = null;
      void this.send();
    }, ms);
  }

  private async send(): Promise<void> {
    if (this.disposed || this.status !== "sending" || this.inFlight) return;
    if (this.sent >= this.track.length) {
      this.maybeDone();
      return;
    }
    const size = this.skip ? MAX_BATCH : REPLAY_BATCH;
    const batch = this.track.slice(this.sent, this.sent + size);
    const startedAt = Date.now();
    this.inFlight = true;
    const result = await postPoints(this.api, this.runId, batch);
    this.inFlight = false;
    if (this.disposed) return;

    if (result.ok) {
      this.attempt = 0;
      this.sent += batch.length;
      this.persist();
      this.drawTo(this.sent);
      if (this.sent < this.track.length) {
        const wait = this.skip ? 0 : Math.max(0, startedAt + REPLAY_INTERVAL_MS - Date.now());
        this.schedule(wait);
      }
      this.emit();
      return;
    }

    const outcome = sendOutcome(result.problem);
    if (outcome === "retry") {
      this.attempt += 1;
      this.pendingCount = batch.length;
      this.schedule(retryDelayMs(this.attempt));
      this.emit();
      return;
    }
    // Every other answer will not change on a resend: stop at once.
    this.status = outcome === "outOfWindow" ? "error" : outcome;
    this.message = problemMessage(result.problem);
    if (this.drawTimer) clearInterval(this.drawTimer);
    this.drawTimer = null;
    this.emit();
  }

  /** Moves the drawing from where it is to `target` at an even rate over one interval. */
  private drawTo(target: number): void {
    // A batch drawing in progress is at most one tick from its end: finish it first.
    if (this.drawTimer) {
      clearInterval(this.drawTimer);
      this.drawn = this.drawTarget;
    }
    this.drawTarget = target;
    const from = this.drawn;
    let step = 0;
    this.drawTimer = setInterval(() => {
      step += 1;
      this.drawn = step >= DRAW_STEPS ? target : from + Math.round(((target - from) * step) / DRAW_STEPS);
      if (this.drawn >= target) {
        if (this.drawTimer) clearInterval(this.drawTimer);
        this.drawTimer = null;
        this.maybeDone();
      }
      this.emit();
    }, DRAW_TICK_MS);
  }

  private maybeDone(): void {
    if (this.status === "sending" && this.sent >= this.track.length && this.drawn >= this.track.length) {
      this.status = "done";
      this.emit();
    }
  }

  private persist(): void {
    // The merge is idempotent, so every acknowledged point is on the server: acceptedTotal is
    // sentCount, never the server's `accepted` sum, which undercounts a resend (F11).
    const next: RunState = { ...this.state, sentCount: this.sent, acceptedTotal: this.sent };
    this.saving = this.saving.then(() => saveRun(this.runId, next)).catch(() => {});
  }
}

export function useReplayRun(opts: { runId: string; state: RunState; api: Api }): {
  drawn: GeoPoint[];
  acceptedTotal: number;
  trackElapsedS: number;
  distanceM: number;
  status: ReplayStatus;
  message: string | null;
  retrying: boolean;
  pendingCount: number;
  skipToFinish(): void;
} {
  const engineRef = useRef<ReplayEngine | null>(null);
  const track = useMemo(
    () => rebase(TRACKS[opts.state.trackId ?? "good_5k"].points, replayBase(opts.state.startedAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opts.runId],
  );
  const [snap, setSnap] = useState<Snapshot>(() => {
    const sent = Math.min(Math.max(0, opts.state.sentCount), track.length);
    return { drawnCount: sent, sentCount: sent, status: "sending", message: null, retrying: false, pendingCount: 0 };
  });

  useEffect(() => {
    // State and api are read once: one engine per mounted run.
    const engine = new ReplayEngine(opts.runId, opts.state, opts.api, track, setSnap);
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.runId]);

  const drawn = useMemo(() => track.slice(0, snap.drawnCount), [track, snap.drawnCount]);
  const distanceM = useMemo(() => trackDistanceM(drawn), [drawn]);
  const first = track[0];
  const last = drawn[drawn.length - 1];
  const trackElapsedS = first && last ? Math.round((Date.parse(last.t) - Date.parse(first.t)) / 1000) : 0;

  return {
    drawn,
    acceptedTotal: snap.sentCount,
    trackElapsedS,
    distanceM,
    status: snap.status,
    message: snap.message,
    retrying: snap.retrying,
    pendingCount: snap.pendingCount,
    skipToFinish: () => engineRef.current?.skipToFinish(),
  };
}
