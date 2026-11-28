export type Problem = { type: string; title: string; status: number; detail: string };

export class ApiError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail || problem.title);
    this.name = "ApiError";
    this.problem = problem;
  }
}

function isProblem(body: unknown): body is Problem {
  if (typeof body !== "object" || body === null) return false;
  const b = body as Record<string, unknown>;
  return typeof b.type === "string";
}

/** Turn an error body into a problem. Anything that is not a problem becomes internal-error. */
export function toProblem(status: number, body: unknown): Problem {
  if (isProblem(body)) {
    const b = body as Partial<Problem>;
    return {
      type: body.type,
      title: typeof b.title === "string" ? b.title : "",
      status: typeof b.status === "number" ? b.status : status,
      detail: typeof b.detail === "string" ? b.detail : "",
    };
  }
  return { type: "internal-error", title: "Server error", status, detail: "The server sent an unexpected reply." };
}

export function networkProblem(_cause?: unknown): Problem {
  return { type: "network", title: "Network error", status: 0, detail: "The server could not be reached." };
}

/** Any thrown value as a problem: an ApiError keeps its own, everything else is a network failure. */
export function asProblem(e: unknown): Problem {
  if (e instanceof ApiError) return e.problem;
  // A reply that arrived but could not be read as JSON is a server fault, not a network one.
  if (e instanceof SyntaxError) return toProblem(200, null);
  return networkProblem(e);
}

export function unwrap<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.error !== undefined || !r.response.ok) {
    throw new ApiError(toProblem(r.response.status, r.error));
  }
  return r.data as T;
}
