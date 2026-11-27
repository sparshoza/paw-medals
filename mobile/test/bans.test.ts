import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..");
const SKIP_FILES = new Set(["schema.d.ts"]);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(entry.name) && !SKIP_FILES.has(entry.name)) out.push(full);
  }
  return out;
}

const banned: [string, (text: string) => boolean][] = [
  ["em dash", (t) => t.includes(String.fromCodePoint(0x2014))],
  ["en dash", (t) => t.includes(String.fromCodePoint(0x2013))],
  ["uppercase transform", (t) => t.includes('textTransform: "uppercase"')],
  ["monospace", (t) => t.includes('"monospace"')],
  ["android ripple", (t) => t.includes("android_ripple={{")],
  ["gradient", (t) => t.includes("LinearGradient")],
  ["shadow colour", (t) => t.includes("shadowColor")],
  ["blur", (t) => t.includes("blurRadius")],
];

test("source carries no banned patterns", () => {
  const files = [...walk(path.join(root, "app")), ...walk(path.join(root, "src"))];
  const hits: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const [name, test_] of banned) {
      if (test_(text)) hits.push(`${path.relative(root, file)}: ${name}`);
    }
  }
  expect(hits).toEqual([]);
});
