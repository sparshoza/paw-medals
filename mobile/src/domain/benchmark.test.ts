import fs from "node:fs";
import path from "node:path";
import benchmark from "../data/benchmark.json";
import { benchmarkLine } from "./benchmark";

describe("benchmarkLine", () => {
  test("reads as the landing page quotes it, with p50 to one decimal", () => {
    expect(benchmarkLine()).toBe(
      "Validates a 2,021 point 5K track in about 1.4 ms (p50, one thread, Intel Core i7-12700H laptop)",
    );
  });

  test("stays in step with docs/benchmarks.md", () => {
    const doc = fs.readFileSync(path.join(__dirname, "..", "..", "..", "docs", "benchmarks.md"), "utf8");
    expect(doc).toContain(`${benchmark.p50_ms.toFixed(3)} ms`);
    expect(doc).toContain(`about ${benchmark.points_per_track} points`);
    expect(doc).toContain(benchmark.cpu);
    expect(doc).toContain("single thread");
    expect(doc).toContain("laptop");
  });
});
