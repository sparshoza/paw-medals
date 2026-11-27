import { ApiError, asProblem, networkProblem, toProblem, unwrap } from "./problem";

describe("toProblem", () => {
  test("keeps a well-formed problem body", () => {
    const p = toProblem(429, { type: "sandbox-limit", title: "t", status: 429, detail: "d" });
    expect(p).toEqual({ type: "sandbox-limit", title: "t", status: 429, detail: "d" });
    expect(p.type).toBe("sandbox-limit");
  });

  test("a non-problem body becomes internal-error", () => {
    const p = toProblem(500, "oops");
    expect(p.type).toBe("internal-error");
    expect(p.status).toBe(500);
  });

  test("a null or half-formed body becomes internal-error", () => {
    expect(toProblem(502, null).type).toBe("internal-error");
    expect(toProblem(422, { detail: [{ msg: "x" }] }).type).toBe("internal-error");
  });

  test("a body with only a type is still a problem", () => {
    expect(toProblem(409, { type: "run-closed" })).toMatchObject({
      type: "run-closed",
      status: 409,
      detail: "",
    });
  });

  test("a thrown fetch becomes a network problem with status 0", () => {
    expect(networkProblem(new TypeError("Failed to fetch"))).toMatchObject({
      type: "network",
      status: 0,
    });
    expect(asProblem(new TypeError("x")).type).toBe("network");
  });
});

describe("unwrap", () => {
  const response = (status: number) => new Response(null, { status });

  test("returns data on success", () => {
    expect(unwrap({ data: [1], response: response(200) })).toEqual([1]);
  });

  test("throws an ApiError carrying the problem", () => {
    const error = { type: "run-closed", title: "Run closed", status: 409, detail: "done" };
    let caught: unknown;
    try {
      unwrap({ error, response: response(409) });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).problem.status).toBe(409);
    expect(asProblem(caught).type).toBe("run-closed");
  });
});
