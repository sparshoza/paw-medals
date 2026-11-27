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

const EM = String.fromCodePoint(0x2014);
const EN = String.fromCodePoint(0x2013);

const banned: Record<string, RegExp> = {
  "em dash": new RegExp(EM),
  "en dash": new RegExp(EN),
  "uppercase transform": /textTransform\s*:\s*["'`]uppercase/,
  monospace: /["'`](monospace|Courier(?: New)?|Menlo|Consolas)["'`]/i,
  "android ripple": /android_ripple\s*=/,
  gradient: /LinearGradient|RadialGradient|linear-gradient|radial-gradient/,
  "shadow colour": /shadowColor/,
  blur: /blurRadius|backdropFilter|filter\s*:\s*["'`]blur/,
};

const flagged: Record<string, string[]> = {
  "em dash": [`a ${EM} b`],
  "en dash": [`1${EN}2`],
  "uppercase transform": [
    'textTransform: "uppercase"',
    "textTransform: 'uppercase'",
    "textTransform:`uppercase`",
    'textTransform : "uppercase"',
  ],
  monospace: ['fontFamily: "monospace"', "fontFamily: 'monospace'", "fontFamily: `Menlo`", '"Courier"'],
  "android ripple": ["android_ripple={{ color: 'x' }}", "android_ripple={rippleCfg}", "android_ripple = {x}"],
  gradient: ["<LinearGradient />", "background: linear-gradient(red, blue)"],
  "shadow colour": ["shadowColor: '#000'"],
  blur: ["blurRadius={4}", "backdropFilter: 'blur(4px)'"],
};

const clean = `export const a = { textTransform: "none", fontFamily: "Inter_400Regular", shadowOpacity: 0 };`;

describe("ban detectors", () => {
  for (const [name, samples] of Object.entries(flagged)) {
    test.each(samples)(`${name} flags %s`, (sample) => {
      expect(banned[name]!.test(sample)).toBe(true);
    });
  }
  test("a clean fixture trips no detector", () => {
    for (const [name, re] of Object.entries(banned)) {
      expect([name, re.test(clean)]).toEqual([name, false]);
    }
  });
});

test("source carries no banned patterns", () => {
  const files = [...walk(path.join(root, "app")), ...walk(path.join(root, "src"))];
  const hits: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    for (const [name, re] of Object.entries(banned)) {
      if (re.test(text)) hits.push(`${path.relative(root, file)}: ${name}`);
    }
  }
  expect(hits).toEqual([]);
});
