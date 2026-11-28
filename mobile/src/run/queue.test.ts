import type { GeoPoint } from "../domain/geo";
import { PointQueue, retryDelayMs, sendOutcome } from "./queue";

const p = (s: number): GeoPoint => ({
  t: new Date(Date.parse("2026-11-28T14:00:00Z") + s * 1000).toISOString(),
  lat: 51.5,
  lon: -0.12 + s / 1e5,
});

describe("retryDelayMs", () => {
  it("backs off 2, 4, 8 s, then every 15 s", () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelayMs)).toEqual([2000, 4000, 8000, 15000, 15000, 15000]);
  });
});

describe("PointQueue", () => {
  it("starts from saved points and pushes to the back", () => {
    const q = new PointQueue([p(0), p(3)]);
    q.push([p(6)]);
    expect(q.size).toBe(3);
    expect(q.all()).toEqual([p(0), p(3), p(6)]);
  });

  it("peek returns up to max from the front without removing", () => {
    const q = new PointQueue([p(0), p(3), p(6)]);
    expect(q.peek(2)).toEqual([p(0), p(3)]);
    expect(q.size).toBe(3);
  });

  it("ack removes from the front", () => {
    const q = new PointQueue([p(0), p(3), p(6)]);
    q.ack(2);
    expect(q.all()).toEqual([p(6)]);
  });

  it("dropBefore removes points earlier than the instant", () => {
    const q = new PointQueue([p(-6), p(-3), p(0), p(3)]);
    q.dropBefore(p(0).t);
    expect(q.all()).toEqual([p(0), p(3)]);
  });

  it("all returns a copy", () => {
    const q = new PointQueue([p(0)]);
    q.all().push(p(9));
    expect(q.size).toBe(1);
  });
});

describe("sendOutcome", () => {
  const prob = (status: number, type: string) => ({ status, type, title: "", detail: "" });
  it("backs off on network, server and plain rate-limit failures", () => {
    expect(sendOutcome(prob(0, "network"))).toBe("retry");
    expect(sendOutcome(prob(500, "internal-error"))).toBe("retry");
    expect(sendOutcome(prob(503, "unavailable"))).toBe("retry");
    expect(sendOutcome(prob(429, "rate-limited"))).toBe("retry");
  });

  it("stops at once on everything the server will keep refusing", () => {
    expect(sendOutcome(prob(429, "sandbox-limit"))).toBe("limit");
    expect(sendOutcome(prob(401, "invalid-token"))).toBe("ended");
    expect(sendOutcome(prob(409, "run-closed"))).toBe("closed");
    expect(sendOutcome(prob(422, "too-many-points"))).toBe("full");
    expect(sendOutcome(prob(422, "out-of-window"))).toBe("outOfWindow");
    expect(sendOutcome(prob(413, "too-large"))).toBe("error");
    expect(sendOutcome(prob(415, "unsupported-media"))).toBe("error");
    expect(sendOutcome(prob(422, "validation-error"))).toBe("error");
  });
});
