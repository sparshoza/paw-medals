import { resolveConfig } from "./config";

const REPO = "https://github.com/sparshoza/paw-medals";

describe("resolveConfig", () => {
  test("web with no API url uses the same origin", () => {
    const c = resolveConfig({}, true);
    expect(c.apiUrl).toBe("");
    expect(c.apiUrlError).toBeNull();
  });

  test("native with no API url reports a configuration error", () => {
    expect(resolveConfig({}, false).apiUrlError).toBe(
      "This build has no server address. Set EXPO_PUBLIC_API_URL and rebuild.",
    );
  });

  test("a native URL without an http(s) scheme is rejected", () => {
    const c = resolveConfig({ EXPO_PUBLIC_API_URL: "10.0.2.2:8000" }, false);
    expect(c.apiUrlError).toBe(
      "The server address must start with http:// or https://. Fix EXPO_PUBLIC_API_URL and rebuild.",
    );
    expect(resolveConfig({ EXPO_PUBLIC_API_URL: "https://api.example.test" }, false).apiUrlError).toBeNull();
  });

  test("a trailing slash is removed", () => {
    const c = resolveConfig({ EXPO_PUBLIC_API_URL: "http://10.0.2.2:8000/" }, false);
    expect(c.apiUrl).toBe("http://10.0.2.2:8000");
    expect(c.apiUrlError).toBeNull();
  });

  test("demo mode is on unless set to 0", () => {
    expect(resolveConfig({}, true).demoMode).toBe(true);
    expect(resolveConfig({ EXPO_PUBLIC_DEMO_MODE: "1" }, true).demoMode).toBe(true);
    expect(resolveConfig({ EXPO_PUBLIC_DEMO_MODE: "0" }, true).demoMode).toBe(false);
  });

  test("links have defaults and overrides", () => {
    const d = resolveConfig({}, true);
    expect(d.repoUrl).toBe(REPO);
    expect(d.benchmarksUrl).toBe(`${REPO}/blob/main/docs/benchmarks.md`);
    expect(d.portfolioUrl).toBe("");
    expect(d.demoUrl).toBe("");
    const o = resolveConfig(
      {
        EXPO_PUBLIC_REPO_URL: "https://example.test/r",
        EXPO_PUBLIC_PORTFOLIO_URL: "https://example.test/p",
        EXPO_PUBLIC_DEMO_URL: "https://example.test/d",
      },
      true,
    );
    expect(o.benchmarksUrl).toBe("https://example.test/r/blob/main/docs/benchmarks.md");
    expect(o.portfolioUrl).toBe("https://example.test/p");
    expect(o.demoUrl).toBe("https://example.test/d");
  });
});
