import createClient, { type Client, type Middleware } from "openapi-fetch";

import type { paths } from "./schema";

export type Api = Client<paths>;

export type ApiOptions = {
  baseUrl: string;
  getToken: () => string | null;
  /** Receives the token the failed request was sent with, so a stale 401 can be ignored. */
  onSessionEnded: (usedToken: string | null) => void;
  fetch?: typeof fetch;
};

const SESSION_ENDING = new Set(["invalid-token", "session-expired"]);

export function createApi(opts: ApiOptions): Api {
  const api = createClient<paths>({
    baseUrl: opts.baseUrl,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });
  const middleware: Middleware = {
    onRequest({ request }) {
      const token = opts.getToken();
      if (token) request.headers.set("Authorization", `Bearer ${token}`);
      return request;
    },
    async onResponse({ request, response }) {
      if (response.status === 401) {
        const body: unknown = await response
          .clone()
          .json()
          .catch(() => null);
        const type = (body as { type?: unknown } | null)?.type;
        if (typeof type === "string" && SESSION_ENDING.has(type)) {
          const auth = request.headers.get("Authorization");
          opts.onSessionEnded(auth?.startsWith("Bearer ") ? auth.slice(7) : null);
        }
      }
      return undefined;
    },
  };
  api.use(middleware);
  return api;
}
