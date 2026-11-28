import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "../api/client";
import { problemMessage } from "../api/messages";
import { haversineM, reanchor, trackDistanceM as pathM, type GeoPoint } from "../domain/geo";
import { heartbeat, keepFix, shouldFlush, SIGNAL_LOST_MS, startedAtMs, type Fix } from "./gps";
import { watchFixes } from "./location";
import { MAX_BATCH, PointQueue, postPoints, retryDelayMs, sendOutcome } from "./queue";
import { loadRun, saveRun, type RunState } from "./runStore";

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
  /** True while a failed batch waits to be sent again. */
  retrying: boolean;
  status: GpsStatus;
  message: string | null;
};

type LatLon = { lat: number; lon: number };

/** Monotonic milliseconds, unaffected by changes to the device's wall clock. */
export type Monotonic = () => number;
const defaultMonotonic: Monotonic = () => performance.now();

const TICK_MS = 1000;
const SAVE_EVERY_MS = 10000;

const toFix = (p: GeoPoint): Fix => ({ t: Date.parse(p.t), lat: p.lat, lon: p.lon, accuracy: null });
const toPoint = (f: Fix): GeoPoint => ({ t: new Date(f.t).toISOString(), lat: f.lat, lon: f.lon });

/**
 * Live GPS tracking. Kept fixes are stored raw (`points` all, `queued` unsent), sent one request
 * at a time every 30 s or at 20 buffered points, with backoff on transient failures and an
 * immediate stop on answers a resend cannot change. In demo mode each batch is re-anchored at
 * send time against one anchor fixed for the run, so batches stay continuous.
 *
 * Time: point timestamps come from the fix clock only. Heartbeats and the on-screen clock add
 * monotonic time since the last fix; the wall clock is never used.
 *
 * Accepted limitation: the server rejects a batch whole when any point is later than the race
 * `window_end` plus 2 h, so a batch that crosses that instant loses its in-window points too.
 * The run then reads `windowOver` and can still be finished with what was already sent.
 */
class GpsEngine {
  private kept: GeoPoint[];
  /** The array handed to React; replaced only when `kept` changes. */
  private keptView: GeoPoint[];
  private queue: PointQueue;
  private sentCount: number;
  private anchor: LatLon | null;
  /** Last kept point, real fix or heartbeat, and its monotonic time. */
  private lastKept: Fix | null;
  private lastKeptAt: number;
  /** Last kept real fix and when it arrived (monotonic). None after a restore until a new fix. */
  private lastReal: { fix: Fix; at: number } | null = null;
  private lastAnyFixAt: number;
  private lastFlushAt: number;
  private lastSaveAt = -Infinity;
  private dirty = false;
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
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> = Promise.resolve();
  private drained: (() => void)[] = [];

  constructor(
    private readonly runId: string,
    private readonly state: RunState,
    private readonly api: Api,
    private readonly demoMode: boolean,
    private readonly mono: Monotonic,
    private readonly onChange: (s: Snapshot) => void,
  ) {
    const now = mono();
    this.startMs = startedAtMs(state.startedAt);
    this.kept = state.points.slice();
    this.keptView = this.kept.slice();
    this.queue = new PointQueue(state.queued);
    this.sentCount = Math.max(state.sentCount, 0);
    const first = this.kept[0] ?? state.queued[0];
    this.anchor = state.anchor ?? (first ? { lat: first.lat, lon: first.lon } : null);
    const last = this.kept[this.kept.length - 1];
    this.lastKept = last ? toFix(last) : null;
    this.lastKeptAt = now;
    this.lastAnyFixAt = now;
    this.lastFlushAt = now;
    this.distanceM = pathM(this.kept);
  }

  snapshot(): Snapshot {
    const first = this.kept[0];
    let elapsedMs = 0;
    if (first && this.lastKept) {
      elapsedMs = this.lastKept.t - Date.parse(first.t);
      if (this.status === "tracking" && !this.stopping) elapsedMs += this.mono() - this.lastKeptAt;
    }
    return {
      kept: this.keptView,
      acceptedTotal: this.sentCount,
      queued: this.queue.size,
      elapsedS: Math.max(0, Math.floor(elapsedMs / 1000)),
      distanceM: this.distanceM,
      signalLost: this.signalLost,
      retrying: this.attempt > 0 && this.status === "tracking",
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
    // Leaving the screen mid-run keeps the latest fixes.
    if (this.dirty) this.persist(true);
    this.disposed = true;
    if (this.startTimer) clearTimeout(this.startTimer);
    this.halt();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.retryTimer = null;
    this.saveTimer = null;
    this.resolveDrained();
  }

  /** Stops tracking, then sends everything buffered. Resolves once drained or stopped by the server. */
  stop(): Promise<void> {
    if (this.status !== "tracking") return Promise.resolve();
    this.stopping = true;
    this.halt();
    this.persist(true);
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
    const now = this.mono();
    this.lastAnyFixAt = now;
    this.signalLost = false;
    // Spacing is measured from the last real fix, so a heartbeat never pushes a real fix out.
    // A fix that is not after the last kept point would break time order and is dropped.
    const spacingRef = this.lastReal?.fix ?? this.lastKept;
    const inOrder = !this.lastKept || f.t > this.lastKept.t;
    if (inOrder && keepFix(f, spacingRef, this.startMs)) {
      this.lastReal = { fix: f, at: now };
      this.add(f);
    } else {
      this.emit();
    }
  }

  private add(f: Fix): void {
    const p = toPoint(f);
    const prev = this.kept[this.kept.length - 1];
    if (prev) this.distanceM += haversineM(prev, p);
    this.anchor ??= { lat: f.lat, lon: f.lon };
    this.kept.push(p);
    this.keptView = this.kept.slice();
    this.queue.push([p]);
    this.lastKept = f;
    this.lastKeptAt = this.mono();
    this.persist();
    this.maybeFlush();
    this.emit();
  }

  private tick(): void {
    if (this.disposed || this.status !== "tracking") return;
    const now = this.mono();
    this.signalLost = now - this.lastAnyFixAt >= SIGNAL_LOST_MS;
    const beat =
      this.lastReal && this.lastKept
        ? heartbeat(this.lastReal.fix, now - this.lastReal.at, this.lastKept.t)
        : null;
    if (beat) {
      this.add(beat);
    } else {
      this.maybeFlush();
      this.emit();
    }
  }

  private canSend(): boolean {
    return !this.disposed && !this.inFlight && this.retryTimer === null && this.status === "tracking";
  }

  private maybeFlush(): void {
    if (this.canSend() && shouldFlush(this.queue.size, this.mono() - this.lastFlushAt)) void this.flush();
  }

  private async flush(): Promise<void> {
    const batch = this.queue.peek(MAX_BATCH);
    if (batch.length === 0 || !this.canSend()) {
      this.checkDrained();
      return;
    }
    this.inFlight = true;
    this.lastFlushAt = this.mono();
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
      this.persist(true);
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
      this.persist(true);
      this.emit();
      return;
    }
    if (outcome === "outOfWindow" && !this.droppedEarly && this.hasEarlyPoints()) {
      // Points from before `started_at` sink the whole batch: drop them and resend once.
      this.droppedEarly = true;
      this.queue.dropBefore(new Date(this.startMs).toISOString());
      this.kept = this.kept.filter((p) => Date.parse(p.t) >= this.startMs);
      this.keptView = this.kept.slice();
      this.distanceM = pathM(this.kept);
      this.persist(true);
      void this.flush();
      return;
    }
    // Nothing a resend can change: stop sending at once, keep what is stored.
    this.status = outcome === "outOfWindow" ? "windowOver" : outcome;
    this.message = problemMessage(result.problem);
    this.halt();
    this.persist(true);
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

  /**
   * Stores the run, merged into what is stored now so fields other screens own survive.
   * A new fix writes at most every 10 s; acks, failures, drops, stop and leaving write at once.
   */
  private persist(force = false): void {
    // After a 401 the session has cleared every run key; never bring this one back.
    if (this.status === "ended" || this.disposed) return;
    this.dirty = true;
    const now = this.mono();
    if (!force && now - this.lastSaveAt < SAVE_EVERY_MS) {
      this.saveTimer ??= setTimeout(() => {
        this.saveTimer = null;
        this.persist(true);
      }, this.lastSaveAt + SAVE_EVERY_MS - now);
      return;
    }
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirty = false;
    this.lastSaveAt = now;
    const fields: Partial<RunState> = {
      points: this.kept.slice(),
      queued: this.queue.all(),
      sentCount: this.sentCount,
      acceptedTotal: this.sentCount,
      anchor: this.anchor,
    };
    this.saving = this.saving
      .then(async () => {
        const stored = await loadRun(this.runId);
        await saveRun(this.runId, { ...(stored ?? this.state), ...fields });
      })
      .catch(() => {});
  }
}

export function useGpsRun(opts: {
  runId: string;
  state: RunState;
  api: Api;
  demoMode: boolean;
  /** Injectable for tests; defaults to `performance.now()`. */
  monotonic?: Monotonic;
}): Snapshot & { stop(): Promise<void> } {
  const engineRef = useRef<GpsEngine | null>(null);
  const [snap, setSnap] = useState<Snapshot>(() => {
    const kept = opts.state.points.slice();
    return {
      kept,
      acceptedTotal: opts.state.sentCount,
      queued: opts.state.queued.length,
      elapsedS: 0,
      distanceM: pathM(kept),
      signalLost: false,
      retrying: false,
      status: "tracking",
      message: null,
    };
  });

  useEffect(() => {
    // State, api and demo mode are read once: one engine per mounted run.
    const engine = new GpsEngine(
      opts.runId,
      opts.state,
      opts.api,
      opts.demoMode,
      opts.monotonic ?? defaultMonotonic,
      setSnap,
    );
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
