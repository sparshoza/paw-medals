import fs from "node:fs";
import path from "node:path";

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8")) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

test("every dependency is pinned exactly", () => {
  const all = { ...pkg.dependencies, ...pkg.devDependencies };
  const exact = /^\d+\.\d+\.\d+(-[\w.]+)?$/;
  const loose = Object.entries(all).filter(([, v]) => !exact.test(v));
  expect(loose).toEqual([]);
  expect(Object.keys(all)).not.toContain("expo-task-manager");
});
