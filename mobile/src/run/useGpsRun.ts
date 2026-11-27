import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "../api/client";
import { problemMessage } from "../api/messages";
import { haversineM, reanchor, type GeoPoint } from "../domain/geo";
import { heartbeat, keepFix, shouldFlush, SIGNAL_LOST_MS, startedAtMs, type Fix } from "./gps";
import { watchFixes } from "./location";
import { MAX_BATCH, PointQueue, postPoints, retryDelayMs, sendOutcome } from "./queue";
import { saveRun, type RunState } from "./runStore";

export type GpsStatus =
  | "tracking"
  | "stopped"
  | "limit"
  | "ended"
  | "windowOver"
  | "closed"
  | "full"
  | "error";

type Snapshot = {
  kept: GeoPoint[];
  acceptedTotal: number;
  queued: number;
  elapsedS: number;
  distanceM: number;
  signalLost: boolean;
  status: GpsStatus;
  message: string | null;
};

type LatLon = { lat: number; lon: number };

const TICK_MS = 1000;

const toFix = (p: GeoPoint): Fix => ({ t: Date.parse(p.t), lat: p.lat, lon: p.lon, accuracy: null });
const toPoint = (f: Fix): GeoPoint => ({ t: new Date(f.t).toISOString(), lat: f.lat, lon: f.lon });

/**
 * Live GPS tracking. Kept fixes are stored raw (`points` all, `queued` unsent) after every fix,
 * sent one request at a time every 30 s or at 20 buffered points, with backoff on transient
 * failures and an immediate stop on answers a resend cannot change. In demo mode each batch is
 * re-anchored at send time against one anchor fixed for the run, so batches stay continuous.
 */
class GpsEngine {
  private kept: GeoPoint[];
  private queue: PointQueue;
  private sentCount: number;
  private anchor: LatLon | null;
  private lastKept: Fix | null;
  private lastPointAt: number;
  private lastRealFixAt: number;
  private lastFlushAt: number;
  private distanceM: number;
  private readonly startMs: number;
  private status: GpsStatus = "tracking";
  private message: string | null = null;
  private signalLost = false;
  private inFlight = false;
  private attempt = 0;
  private droppedEarly = false;
  private stopping = false;
  private disposed = false;
  private unwatch: (() => void) | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> = Promise.resolve();
  private drained: (() => void)[] = [];

  constructor(
    private readonly runId: string,
    private readonly state: RunState,
    private readonly api: Api,
    private readonly demoMode: boolean,
    private readonly onChange: (s: Snapshot) => void,
  ) {
    const now = Date.now();
    this.startMs = startedAtMs(state.startedAt);
    this.kept = state.points.slice();
    this.queue = new PointQueue(state.queued);
    this.sentCount = Math.max(state.sentCount, 0);
    const first = this.kept[0] ?? state.queued[0];
    this.anchor = state.anchor ?? (first ? { lat: first.lat, lon: first.lon } : null);
    const last = this.kept[this.kept.length - 1];
    this.lastKept = last ? toFix(last) : null;
    this.lastPointAt = this.lastKept?.t ?? now;
    this.lastRealFixAt = now;
    this.lastFlushAt = now;
    this.distanceM = 0;
    for (let i = 1; i < this.kept.length; i++) this.distanceM += haversineM(this.kept[i - 1]!, this.kept[i]!);
  }

  snapshot(): Snapshot {
    const first = this.kept[0];
    const end = this.status === "tracking" ? Date.now() : (this.lastKept?.t ?? 0);
    const elapsedS = first ? Math.max(0, Math.floor((end - Date.parse(first.t)) / 1000)) : 0;
    return {
      kept: this.kept.slice(),
      acceptedTotal: this.sentCount,
      queued: this.queue.size,
      elapsedS,
      distanceM: this.distanceM,
      signalLost: this.signalLost,
      status: this.status,
      message: this.message,
    };
  }

  start(): void {
    // Deferred so a mount that is torn down at once (strict mode) never watches or sends.
    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      this.begin();
    }, 0);
  }

  private begin(): void {
    this.ticker = setInterval(() => this.tick(), TICK_MS);
    watchFixes((f) => this.onFix(f))
      .then((stop) => {
        if (this.disposed || this.stopping || this.status !== "tracking") stop();
        else this.unwatch = stop;
      })
      .catch(() => {
        // No fixes will come: the signal-lost line says so after 20 s.
      });
    // Points saved before a restart go first (Review Focus 3).
    if (this.queue.size > 0) void this.flush();
  }

  dispose(): void {
    this.disposed = true;
    if (this.startTimer) clearTimeout(this.startTimer);
    this.halt();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.resolveDrained();
  }

  /** Stops tracking, then sends everything buffered. Resolves once drained or stopped by the server. */
  stop(): Promise<void> {
    if (this.status !== "tracking") return Promise.resolve();
    this.stopping = true;
    this.halt();
    const done = new Promise<void>((resolve) => this.drained.push(resolve));
    if (this.canSend()) void this.flush();
    this.checkDrained();
    return done;
  }

  private halt(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.unwatch?.();
    this.unwatch = null;
  }

  private emit(): void {
    if (!this.disposed) this.onChange(this.snapshot());
  }

  private onFix(f: Fix): void {
    if (this.disposed || this.stopping || this.status !== "tracking") return;
    this.lastRealFixAt = Date.now();
    this.signalLost = false;
    if (keepFix(f, this.lastKept, this.startMs)) this.add(f);
    else this.emit();
  }

  private add(f: Fix): void {
    const p = toPoint(f);
    const prev = this.kept[this.kept.length - 1];
    if (prev) this.distanceM += haversineM(prev, p);
    this.anchor ??= { lat: f.lat, lon: f.lon };
    this.kept.push(p);
    this.queue.push([p]);
    this.lastKept = f;
    this.lastPointAt = f.t;
    this.persist();
    this.maybeFlush();
    this.emit();
  }

  private tick(): void {
    if (this.disposed || this.status !== "tracking") return;
    const now = Date.now();
    this.signalLost = now - this.lastRealFixAt >= SIGNAL_LOST_MS;
    const beat = this.lastKept ? heartbeat(this.lastKept, now, this.lastPointAt) : null;
    if (beat) this.add(beat);
    else {
      this.maybeFlush();
      this.emit();
    }
  }

  private canSend(): boolean {
    return !this.disposed && !this.inFlight && this.retryTimer === null && this.isSending();
  }

  private isSending(): boolean {
    return this.status === "tracking";
  }

  private maybeFlush(): void {
    if (this.canSend() && shouldFlush(this.queue.size, Date.now() - this.lastFlushAt)) void this.flush();
  }

  private async flush(): Promise<void> {
    const batch = this.queue.peek(MAX_BATCH);
    if (batch.length === 0 || !this.canSend()) {
      this.checkDrained();
      return;
    }
    this.inFlight = true;
    this.lastFlushAt = Date.now();
    const anchor = this.anchor ?? batch[0]!;
    const body = this.demoMode ? reanchor(batch, anchor) : batch;
    const result = await postPoints(this.api, this.runId, body);
    this.inFlight = false;
    if (this.disposed) return;

    if (result.ok) {
      this.attempt = 0;
      this.droppedEarly = false;
      this.queue.ack(batch.length);
      // Each point leaves the queue once, so this counts distinct sent points (F11).
      this.sentCount += batch.length;
      this.persist();
      if (this.queue.size > 0 && (this.stopping || shouldFlush(this.queue.size, 0))) void this.flush();
      this.checkDrained();
      this.emit();
      return;
    }

    const outcome = sendOutcome(result.problem);
    if (outcome === "retry") {
      this.attempt += 1;
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        void this.flush();
      }, retryDelayMs(this.attempt));
      this.emit();
      return;
    }
    if (outcome === "outOfWindow" && !this.droppedEarly && this.hasEarlyPoints()) {
      // Points from before `started_at` sink the whole batch: drop them and resend once.
      this.droppedEarly = true;
      const startIso = new Date(this.startMs).toISOString();
      this.queue.dropBefore(startIso);
      this.kept = this.kept.filter((p) => Date.parse(p.t) >= this.startMs);
      this.persist();
      void this.flush();
      return;
    }
    // Nothing a resend can change: stop sending at once, keep what is stored.
    this.status = outcome === "outOfWindow" ? "windowOver" : outcome;
    this.message = problemMessage(result.problem);
    this.halt();
    this.resolveDrained();
    this.emit();
  }

  private hasEarlyPoints(): boolean {
    return this.queue.all().some((p) => Date.parse(p.t) < this.startMs);
  }

  private checkDrained(): void {
    if (!this.stopping || this.inFlight || this.queue.size > 0) return;
    if (this.status === "tracking") this.status = "stopped";
    this.resolveDrained();
    this.emit();
  }

  private resolveDrained(): void {
    this.drained.splice(0).forEach((resolve) => resolve());
  }

  private persist(): void {
    // After a 401 the session has cleared every run key; never bring this one back.
    if (this.status === "ended") return;
    const next: RunState = {
      ...this.state,
      points: this.kept.slice(),
      queued: this.queue.all(),
      sentCount: this.sentCount,
      acceptedTotal: this.sentCount,
      anchor: this.anchor,
    };
    this.saving = this.saving.then(() => saveRun(this.runId, next)).catch(() => {});
  }
}

export function useGpsRun(opts: { runId: string; state: RunState; api: Api; demoMode: boolean }): Snapshot & {
  stop(): Promise<void>;
} {
  const engineRef = useRef<GpsEngine | null>(null);
  const [snap, setSnap] = useState<Snapshot>(() => {
    const kept = opts.state.points.slice();
    let distanceM = 0;
    for (let i = 1; i < kept.length; i++) distanceM += haversineM(kept[i - 1]!, kept[i]!);
    return {
      kept,
      acceptedTotal: opts.state.sentCount,
      queued: opts.state.queued.length,
      elapsedS: 0,
      distanceM,
      signalLost: false,
      status: "tracking",
      message: null,
    };
  });

  useEffect(() => {
    // State, api and demo mode are read once: one engine per mounted run.
    const engine = new GpsEngine(opts.runId, opts.state, opts.api, opts.demoMode, setSnap);
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.runId]);

  const stop = useCallback(() => engineRef.current?.stop() ?? Promise.resolve(), []);
  return { ...snap, stop };
}
