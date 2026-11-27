import benchmark from "../data/benchmark.json";

/**
 * The one measured line the landing page quotes. The numbers come from the exported app data
 * and a test keeps them in step with docs/benchmarks.md.
 */
export function benchmarkLine(): string {
  return `Validates a ${benchmark.points_per_track} point 5K track in about ${benchmark.p50_ms.toFixed(1)} ms (p50, one thread, ${benchmark.cpu} laptop)`;
}
