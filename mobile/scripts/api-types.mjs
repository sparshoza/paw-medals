// Generate src/api/schema.d.ts from openapi.json, or with --check verify it is current.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = path.join(root, "openapi.json");
const target = path.join(root, "src", "api", "schema.d.ts");
const check = process.argv.includes("--check");
const cli = path.join(root, "node_modules", "openapi-typescript", "bin", "cli.js");

const tmpDir = check ? fs.mkdtempSync(path.join(os.tmpdir(), "api-types-")) : null;
const out = check ? path.join(tmpDir, "schema.d.ts") : target;

fs.mkdirSync(path.dirname(target), { recursive: true });
const run = spawnSync(process.execPath, [cli, input, "-o", out], { stdio: "inherit" });
if (run.status !== 0) process.exit(run.status ?? 1);

if (check) {
  const norm = (file) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const current = fs.existsSync(target) ? norm(target) : null;
  const fresh = norm(out);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  if (current !== fresh) {
    console.error("src/api/schema.d.ts is stale. Run: npm --prefix mobile run api:gen");
    process.exit(1);
  }
}
