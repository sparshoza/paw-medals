export type Route = (req: {
  body: unknown;
  query: URLSearchParams;
  params: Record<string, string>;
}) => unknown | Response;

export type FakeCall = {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
};

const unmatched: string[] = [];

/** Throws (and clears the list) when any fake saw a call that no route matched. */
export function assertNoUnmatchedCalls(): void {
  if (unmatched.length === 0) return;
  const list = unmatched.splice(0).join(", ");
  throw new Error(`fakeApi: unmatched calls: ${list}`);
}

export function problemResponse(status: number, type: string, detail = ""): Response {
  const body = { type, title: type, status, detail: detail || type };
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
}

function compile(key: string): { method: string; re: RegExp; names: string[] } {
  const space = key.indexOf(" ");
  const method = key.slice(0, space).toUpperCase();
  const names: string[] = [];
  const pattern = key
    .slice(space + 1)
    .split("/")
    .map((seg) => {
      if (seg.startsWith(":")) {
        names.push(seg.slice(1));
        return "([^/]+)";
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { method, re: new RegExp(`^${pattern}$`), names };
}

/** A fetch stand-in. Keys look like "POST /api/v1/runs/:id/points"; an unmatched call throws. */
export function fakeApi(routes: Record<string, Route>): {
  fetch: typeof fetch;
  calls: FakeCall[];
} {
  const table = Object.entries(routes).map(([key, handler]) => ({ ...compile(key), handler }));
  const calls: FakeCall[] = [];

  const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const text = ["GET", "HEAD"].includes(method) ? "" : await request.text();
    let body: unknown = undefined;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });
    calls.push({ method, path: url.pathname, body, headers });

    for (const route of table) {
      if (route.method !== method) continue;
      const m = route.re.exec(url.pathname);
      if (!m) continue;
      const params: Record<string, string> = {};
      route.names.forEach((name, i) => {
        params[name] = decodeURIComponent(m[i + 1] ?? "");
      });
      const result = route.handler({ body, query: url.searchParams, params });
      if (result instanceof Response) return result;
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    // Recorded so the jest afterEach check fails the test even if the caller swallows the error.
    unmatched.push(`${method} ${url.pathname}`);
    throw new Error(`fakeApi: no route for ${method} ${url.pathname}`);
  };

  return { fetch: fakeFetch as typeof fetch, calls };
}
