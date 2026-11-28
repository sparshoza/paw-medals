import { isWeb } from "./platform";

export type AppConfig = {
  apiUrl: string;
  apiUrlError: string | null;
  demoMode: boolean;
  repoUrl: string;
  benchmarksUrl: string;
  portfolioUrl: string;
  demoUrl: string;
};

const DEFAULT_REPO_URL = "https://github.com/sparshoza/paw-medals";
const BAD_SCHEME = "The server address must start with http:// or https://. Fix EXPO_PUBLIC_API_URL and rebuild.";
const NO_SERVER = "This build has no server address. Set EXPO_PUBLIC_API_URL and rebuild.";

export function resolveConfig(env: Record<string, string | undefined>, web: boolean): AppConfig {
  const apiUrl = (env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  const repoUrl = (env.EXPO_PUBLIC_REPO_URL?.trim() || DEFAULT_REPO_URL).replace(/\/+$/, "");
  return {
    apiUrl,
    // A relative base only works on web; native needs an absolute server address.
    apiUrlError: web ? null : apiUrl === "" ? NO_SERVER : /^https?:\/\//i.test(apiUrl) ? null : BAD_SCHEME,
    demoMode: env.EXPO_PUBLIC_DEMO_MODE !== "0",
    repoUrl,
    benchmarksUrl: `${repoUrl}/blob/main/docs/benchmarks.md`,
    portfolioUrl: env.EXPO_PUBLIC_PORTFOLIO_URL?.trim() ?? "",
    demoUrl: env.EXPO_PUBLIC_DEMO_URL?.trim() ?? "",
  };
}

// Expo inlines EXPO_PUBLIC_* only for literal `process.env.NAME` reads, so list them out.
export const config: AppConfig = resolveConfig(
  {
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_DEMO_MODE: process.env.EXPO_PUBLIC_DEMO_MODE,
    EXPO_PUBLIC_REPO_URL: process.env.EXPO_PUBLIC_REPO_URL,
    EXPO_PUBLIC_PORTFOLIO_URL: process.env.EXPO_PUBLIC_PORTFOLIO_URL,
    EXPO_PUBLIC_DEMO_URL: process.env.EXPO_PUBLIC_DEMO_URL,
  },
  isWeb(),
);
