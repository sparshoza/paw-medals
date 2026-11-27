import createClient, { type Client, type Middleware } from "openapi-fetch";

import type { paths } from "./schema";

export type Api = Client<paths>;

export type ApiOptions = {
  baseUrl: string;
  getToken: () => string | null;
  onSessionEnded: () => void;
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
    async onResponse({ response }) {
      if (response.status === 401) {
        const body: unknown = await response
          .clone()
          .json()
          .catch(() => null);
        const type = (body as { type?: unknown } | null)?.type;
        if (typeof type === "string" && SESSION_ENDING.has(type)) opts.onSessionEnded();
      }
      return undefined;
    },
  };
  api.use(middleware);
  return api;
}
