import { fakeApi, problemResponse } from "../../test/fakeApi";
import { createApi } from "./client";
import { unwrap } from "./problem";

function setup(token: string | null, routes: Parameters<typeof fakeApi>[0]) {
  const fake = fakeApi(routes);
  const onSessionEnded = jest.fn();
  const api = createApi({
    baseUrl: "http://api.test",
    getToken: () => token,
    onSessionEnded,
    fetch: fake.fetch,
  });
  return { fake, api, onSessionEnded };
}

describe("createApi", () => {
  test("sends the bearer token when there is one", async () => {
    const { fake, api } = setup("tok", { "GET /api/v1/dogs": () => [] });
    expect(unwrap(await api.GET("/api/v1/dogs"))).toEqual([]);
    expect(fake.calls[0]?.headers.authorization).toBe("Bearer tok");
  });

  test("sends no Authorization header without a token", async () => {
    const { fake, api } = setup(null, { "GET /api/v1/dogs": () => [] });
    await api.GET("/api/v1/dogs");
    expect(fake.calls[0]?.headers.authorization).toBeUndefined();
  });

  test("a 401 session-expired ends the session once", async () => {
    const { api, onSessionEnded } = setup("tok", {
      "GET /api/v1/dogs": () => problemResponse(401, "session-expired"),
    });
    const r = await api.GET("/api/v1/dogs");
    expect(r.response.status).toBe(401);
    expect(r.error).toMatchObject({ type: "session-expired" });
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });

  test("a 401 invalid-token ends the session too", async () => {
    const { api, onSessionEnded } = setup("tok", {
      "GET /api/v1/dogs": () => problemResponse(401, "invalid-token"),
    });
    await api.GET("/api/v1/dogs");
    expect(onSessionEnded).toHaveBeenCalledTimes(1);
  });

  test("a 404 not-found does not", async () => {
    const { api, onSessionEnded } = setup("tok", {
      "GET /api/v1/dogs": () => problemResponse(404, "not-found"),
    });
    await api.GET("/api/v1/dogs");
    expect(onSessionEnded).not.toHaveBeenCalled();
  });

  test("path params and JSON bodies reach the fake", async () => {
    const { fake, api } = setup("tok", {
      "POST /api/v1/runs/:id/points": () => ({ accepted: 1 }),
    });
    const points = [{ t: "2026-11-27T10:00:00Z", lat: 1, lon: 2 }];
    await api.POST("/api/v1/runs/{run_id}/points", {
      params: { path: { run_id: "r1" } },
      body: { points },
    });
    expect(fake.calls[0]).toMatchObject({ method: "POST", path: "/api/v1/runs/r1/points" });
    expect(fake.calls[0]?.body).toEqual({ points });
  });
});
