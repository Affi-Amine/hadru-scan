import { posix } from "node:path";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { TEST_FILE } from "../util.js";
import { isGenerated } from "./b1-large-files.js";

// [opinion] thresholds: docs/research/scan-scorecard.md §2.3 B3 (same shares as B1).
export const LONG_FUNCTION_LINES = 100;
const GOOD_SHARE = 0.02;
const OK_SHARE = 0.05;
/** Files read at most; keeps big repos bounded. */
const MAX_FILES = 3000;

const BRACE_LANGS = new Set([
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".java",
  ".go",
  ".cs",
]);

/**
 * Function starts in brace languages: `function f(`, `func f(`, `const f = (…) => {`, and methods
 * (`name(args) {` / `public int name(args) {`). Control flow (`if (…) {`) is excluded by name.
 */
const BRACE_START = [
  /^\s*(export\s+)?(default\s+)?(async\s+)?function\b/,
  /^\s*func\b/,
  /^\s*(export\s+)?(const|let|var)\s+[\w$]+\s*(:[^=]+)?=\s*(async\s+)?(\([^)]*\)|[\w$]+)\s*(:[^=]+)?=>\s*\{\s*$/,
  /^\s*((public|private|protected|static|async|override|readonly|final|abstract|get|set)\s+)*[\w$<>[\],\s]*?[\w$]+\s*\([^;]*\)\s*(:\s*[^{;]+)?(throws [\w.,\s]+)?\{\s*$/,
];
const NOT_FUNCTION = /^\s*(\}\s*)?(if|for|while|switch|catch|with|else|do|try|return|new)\b/;

/** Strips strings and line comments so braces inside them do not count. Approximate by design. */
const code = (line: string) =>
  line
    .replace(/\\./g, "")
    .replace(/(["'`])(?:(?!\1).)*\1/g, '""')
    .replace(/\/\/.*$/, "");

/** Lengths of the functions in one file (regex + brace or indentation matching, not a parser). */
export function functionLengths(path: string, text: string): number[] {
  const lines = text.split("\n");
  const out: number[] = [];
  const ext = posix.extname(path).toLowerCase();
  if (ext === ".py") {
    lines.forEach((line, i) => {
      const m = line.match(/^(\s*)(async\s+)?def\s/);
      if (!m) return;
      const indent = m[1]?.length ?? 0;
      let end = i;
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j] ?? "";
        if (!l.trim()) continue;
        if ((l.match(/^\s*/)?.[0].length ?? 0) <= indent) break;
        end = j;
      }
      out.push(end - i + 1);
    });
    return out;
  }
  if (!BRACE_LANGS.has(ext)) return out;
  lines.forEach((line, i) => {
    if (line.length > 300 || NOT_FUNCTION.test(line) || !BRACE_START.some((re) => re.test(line))) return;
    let depth = 0;
    let opened = false;
    for (let j = i; j < lines.length; j++) {
      for (const c of code(lines[j] ?? "")) {
        if (c === "{") {
          depth += 1;
          opened = true;
        } else if (c === "}") depth -= 1;
      }
      if (opened && depth <= 0) {
        out.push(j - i + 1);
        return;
      }
    }
  });
  return out;
}

export const b3: ScanCheck = {
  id: "B3",
  category: "legibility",
  risk: "low",
  title: t("Fonctions trop longues", "Long functions"),
  rule: rule("E17"),
  async run(ctx) {
    const files = ctx.facts.sourceFiles
      .filter((p) => !TEST_FILE.test(p) && (BRACE_LANGS.has(posix.extname(p)) || p.endsWith(".py")))
      .slice(0, MAX_FILES);
    let total = 0;
    const long: [string, number][] = [];
    for (const p of files) {
      const text = await ctx.read(p, 1024 * 1024);
      if (!text || isGenerated(text)) continue;
      const lengths = functionLengths(p, text);
      total += lengths.length;
      const worst = Math.max(0, ...lengths);
      const n = lengths.filter((x) => x > LONG_FUNCTION_LINES).length;
      for (let k = 0; k < n; k++) long.push([p, worst]);
    }
    if (!total)
      return notApplicable(
        t("Aucune fonction JS/TS/Python/Java/Go trouvée", "No JS/TS/Python/Java/Go function found"),
      );
    const share = long.length / total;
    const byFile = [...new Map(long).entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const pct = (share * 100).toFixed(1);
    return scored(share < GOOD_SHARE ? 10 : share < OK_SHARE ? 5 : 0, {
      confidence: "inferred",
      evidence: [
        { metric: { name: `functions > ${LONG_FUNCTION_LINES} lines`, value: long.length } },
        { metric: { name: "functions", value: total } },
        ...byFile
          .slice(0, 5)
          .map(([path, n]) => ({ path, metric: { name: "longest function, lines", value: n } })),
      ],
      summary: t(
        `${long.length} fonction(s) > 100 lignes (${pct.replace(".", ",")} %, hors tests, estimation)`,
        `${long.length} function(s) > 100 lines (${pct}%, tests excluded, estimate)`,
      ),
    });
  },
};
