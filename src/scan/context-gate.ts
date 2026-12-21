import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { c2 } from "./checks/context/c2-commands.js";
import { c3 } from "./checks/context/c3-paths.js";
import { c4 } from "./checks/context/c4-length.js";
import { c5 } from "./checks/context/c5-facts.js";
import { c6 } from "./checks/context/c6-conflicts.js";
import { c7 } from "./checks/context/c7-freshness.js";
import { c8 } from "./checks/context/c8-generated.js";
import { c9 } from "./checks/context/c9-hidden.js";
import { codeSnippets, lineCount, NEGATED_LINE } from "./detectors/context-files.js";
import { scan } from "./scan.js";

/**
 * Gate for generated context files (benchmarks/hono/prereg.md, Amendment 3): (a) every shell command in the
 * file's code spans and blocks runs, (b) the file is at most 60 lines, (c) scan context checks C2–C9 pass.
 * Commands run through an injected runner (Docker in apps/cli), so packages/scan never imports packages/eval.
 */
export const GATE_MAX_LINES = 60;
export const GATE_CHECKS = [c2, c3, c4, c5, c6, c7, c8, c9];

/** First words that make an inline code span a command (`vp test --run x`, `pnpm exec tsc -p y`). */
const EXECUTABLES = new Set([
  "pnpm",
  "npm",
  "npx",
  "yarn",
  "bun",
  "bunx",
  "node",
  "deno",
  "corepack",
  "tsc",
  "tsgo",
  "vp",
  "vitest",
  "jest",
  "eslint",
  "biome",
  "prettier",
  "oxlint",
  "wrangler",
  "make",
  "just",
  "git",
  "bash",
  "sh",
]);
/** Fences whose every line is a shell command. Other languages (`ts`, `json`) are never run. */
const SHELL_FENCES = new Set(["bash", "sh", "shell", "zsh", "console", "shell-session", "shellsession"]);
/** `<file>`, `{file}`, `path/to/x`, `...`: not runnable as written. */
const PLACEHOLDER = /<[^<>\s]+>|\{[^{}\s]*\}|\bpath\/to\b|\.\.\.|…/;
const INSTALL = /^(?:pnpm|npm|yarn|bun)\s+(?:install|i|ci)(?:\s|$)/;
const ENV_PREFIX = /^(?:[A-Z_][A-Z0-9_]*=\S*\s+)+/;

export interface GateCommand {
  cmd: string;
  line: number;
  /** Install commands get network; everything else runs offline. */
  install: boolean;
}

export interface GateExclusion {
  cmd: string;
  line: number;
  reason: "negated" | "placeholder";
}

const firstWord = (cmd: string) => cmd.replace(ENV_PREFIX, "").split(/\s+/)[0] ?? "";

/** Every shell command in code spans and fenced blocks, in file order, deduplicated. */
export function gateCommands(text: string): { commands: GateCommand[]; excluded: GateExclusion[] } {
  const lines = text.split("\n");
  const snippets = codeSnippets(text);
  const found: { cmd: string; line: number }[] = [];
  for (let i = 0; i < snippets.length; i++) {
    const s = snippets[i] as (typeof snippets)[number];
    let code = s.code.trim();
    if (s.fence !== undefined) {
      // `cmd \` continues on the next line of the same block.
      while (
        code.endsWith("\\") &&
        snippets[i + 1]?.fence !== undefined &&
        snippets[i + 1]?.line === s.line + 1
      ) {
        i += 1;
        code = `${code.slice(0, -1).trimEnd()} ${(snippets[i] as { code: string }).code.trim()}`;
      }
      if (!code || code.startsWith("#")) continue;
      const shell = SHELL_FENCES.has(s.fence);
      if (!shell && (s.fence !== "" || !EXECUTABLES.has(firstWord(code)))) continue;
    } else if (!EXECUTABLES.has(firstWord(code)) || code.split(/\s+/).length < 2) continue;
    found.push({ cmd: code, line: s.line });
  }
  const commands: GateCommand[] = [];
  const excluded: GateExclusion[] = [];
  const seen = new Set<string>();
  for (const f of found) {
    if (seen.has(f.cmd)) continue;
    seen.add(f.cmd);
    if (NEGATED_LINE.test(lines[f.line - 1] ?? "")) excluded.push({ ...f, reason: "negated" });
    else if (PLACEHOLDER.test(f.cmd)) excluded.push({ ...f, reason: "placeholder" });
    else commands.push({ ...f, install: INSTALL.test(f.cmd.replace(ENV_PREFIX, "")) });
  }
  return { commands, excluded };
}

export interface GateRunResult {
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  output: string;
}

export interface GateRunner {
  /** Shown in the report, e.g. "docker hx-agent:hono at /workspace". */
  label: string;
  run(cmd: string, opts: { network: "open" | "none"; timeoutSec: number }): Promise<GateRunResult>;
}

export type GateCommandStatus = "pass" | "fail" | "timeout" | "placeholder" | "skipped" | "not-run";

export interface GateCommandResult {
  cmd: string;
  line: number;
  install: boolean;
  status: GateCommandStatus;
  exitCode?: number | null;
  durationMs?: number;
  /** Last lines of output, for failures. */
  tail?: string;
}

export interface GateCheckResult {
  id: string;
  title: string;
  status: string;
  score: number | null;
  summary: string;
  evidence: string[];
  ok: boolean;
}

export interface GateResult {
  file: string;
  passed: boolean;
  runner: string | null;
  commands: GateCommandResult[];
  commandsOk: boolean;
  lines: { count: number; max: number; ok: boolean };
  checks: GateCheckResult[];
  checksOk: boolean;
  /** Non-blocking observations (CLAUDE.md import, first-line comment). */
  notes: string[];
}

export interface GateOptions {
  /** Context file to gate, relative to `dir` (default AGENTS.md). */
  file?: string;
  maxLines?: number;
  /** Per command (default 900 s). */
  timeoutSec?: number;
  /** Without a runner, commands are listed as `not-run` and (a) fails. */
  runner?: GateRunner;
  log?: (line: string) => void;
}

/** Lines worth showing even when they scrolled out of the tail: failed tests, type errors, missing tools. */
const HIGHLIGHT = /^\s*(×|✗|FAIL\b)|error TS\d+|ERR_PNPM|ERROR|command not found|No such file/;

/**
 * Up to 6 highlighted lines, then the last `n` lines of output; ANSI codes stripped, capped at 1,500
 * chars. Enough for the agent to see which test or command failed.
 */
export function outputTail(output: string, n = 12): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escapes
  const clean = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");
  const all = clean.trimEnd().split("\n");
  const tail = all.slice(-n);
  const shown = new Set(tail);
  const marks = [...new Set(all.slice(0, -n).filter((l) => HIGHLIGHT.test(l) && !shown.has(l)))].slice(0, 6);
  const text = [...marks.map((l) => l.trim()), ...(marks.length ? ["…"] : []), ...tail].join("\n");
  return text.length > 1500 ? `…${text.slice(-1500)}` : text;
}

export async function runContextGate(dir: string, opts: GateOptions = {}): Promise<GateResult> {
  const file = opts.file ?? "AGENTS.md";
  const max = opts.maxLines ?? GATE_MAX_LINES;
  const timeoutSec = opts.timeoutSec ?? 900;
  const log = opts.log ?? (() => {});
  const text = await readFile(join(dir, file), "utf8");

  // (a) Commands: installs first (with network), then the rest offline, in file order.
  const { commands, excluded } = gateCommands(text);
  const results = new Map<string, GateCommandResult>();
  for (const e of excluded)
    results.set(e.cmd, {
      ...e,
      install: false,
      status: e.reason === "negated" ? "skipped" : "placeholder",
    });
  const order = [...commands.filter((c) => c.install), ...commands.filter((c) => !c.install)];
  for (const c of order) {
    if (!opts.runner) {
      results.set(c.cmd, { ...c, status: "not-run" });
      continue;
    }
    log(`gate: $ ${c.cmd}${c.install ? "   (network open)" : ""}`);
    const r = await opts.runner.run(c.cmd, { network: c.install ? "open" : "none", timeoutSec });
    const status: GateCommandStatus = r.timedOut ? "timeout" : r.exitCode === 0 ? "pass" : "fail";
    log(`gate:   ${status} (${(r.durationMs / 1000).toFixed(1)}s)`);
    results.set(c.cmd, {
      ...c,
      status,
      exitCode: r.exitCode,
      durationMs: r.durationMs,
      ...(status === "pass" ? {} : { tail: outputTail(r.output) }),
    });
  }
  const all = [...results.values()].sort((a, b) => a.line - b.line);
  const commandsOk = commands.length > 0 && all.every((c) => c.status === "pass" || c.status === "skipped");

  // (b) Length.
  const count = lineCount(text);

  // (c) Scan context checks, on the directory as the agent sees it (offline, no gitleaks).
  const report = await scan(dir, { checks: GATE_CHECKS, gitleaks: false, lang: "en" });
  const checks: GateCheckResult[] = report.findings.map((f) => ({
    id: f.checkId,
    title: f.title.en,
    status: f.status,
    score: f.score,
    summary: f.summary?.en ?? "",
    evidence: f.evidence.map((e) =>
      [
        e.path && `${e.path}${e.line ? `:${e.line}` : ""}`,
        e.note,
        e.metric && `${e.metric.name} ${e.metric.value}`,
      ]
        .filter(Boolean)
        .join(" "),
    ),
    ok: f.status === "pass" || f.status === "n/a",
  }));
  const checksOk = checks.every((c) => c.ok);

  const notes: string[] = [];
  const first = text.split("\n")[0] ?? "";
  if (!/^\s*<!--.*-->\s*$/.test(first))
    notes.push(`line 1 of ${file} is not a one-line <!-- comment --> with the pin and date`);
  const claude = await readFile(join(dir, "CLAUDE.md"), "utf8").catch(() => null);
  if (file === "AGENTS.md" && (claude === null || claude.trim() !== "@AGENTS.md"))
    notes.push(
      claude === null
        ? "CLAUDE.md is missing (it should contain only `@AGENTS.md`)"
        : "CLAUDE.md should contain only `@AGENTS.md`",
    );

  return {
    file,
    passed: commandsOk && count <= max && checksOk,
    runner: opts.runner?.label ?? null,
    commands: all,
    commandsOk,
    lines: { count, max, ok: count <= max },
    checks,
    checksOk,
    notes,
  };
}

const MARK: Record<GateCommandStatus, string> = {
  pass: "PASS",
  fail: "FAIL",
  timeout: "TIMEOUT",
  placeholder: "FAIL",
  skipped: "SKIP",
  "not-run": "NOT RUN",
};

/** Short plain-text report, written to be pasted back to the agent as a correction prompt. */
export function formatGateReport(r: GateResult): string {
  const out: string[] = [`Context gate: ${r.passed ? "PASS" : "FAIL"} (${r.file})`, ""];
  const ran = r.commands.filter((c) => c.status !== "skipped");
  const ok = ran.filter((c) => c.status === "pass").length;
  out.push(
    `(a) commands: ${r.commandsOk ? "OK" : "FAIL"}, ${ok} of ${ran.length} ran successfully${r.runner ? ` (${r.runner}; network only for install commands)` : " (no runner: not run)"}`,
  );
  if (!r.commands.length) out.push("    no shell command found in code spans or blocks");
  for (const c of r.commands) {
    const meta = [
      `line ${c.line}`,
      c.install ? "network open" : null,
      c.exitCode !== undefined && c.status !== "pass" ? `exit ${c.exitCode ?? "killed"}` : null,
      c.durationMs !== undefined ? `${(c.durationMs / 1000).toFixed(1)}s` : null,
    ].filter(Boolean);
    let why = "";
    if (c.status === "placeholder")
      why = ": has a placeholder; write a command that runs as is (use a real file path)";
    if (c.status === "skipped") why = ': on a "don\'t" line, not run';
    out.push(`  ${MARK[c.status].padEnd(7)} \`${c.cmd}\` (${meta.join(", ")})${why}`);
    if (c.tail) for (const l of c.tail.split("\n")) out.push(`          | ${l}`);
  }
  out.push(`(b) length: ${r.lines.ok ? "OK" : "FAIL"}, ${r.lines.count} lines (max ${r.lines.max})`);
  out.push(`(c) scan context checks C2–C9: ${r.checksOk ? "OK" : "FAIL"}`);
  for (const c of r.checks) {
    out.push(
      `  ${(c.ok ? "PASS" : "FAIL").padEnd(7)} ${c.id} ${c.title}: ${c.status}${c.score === null ? "" : ` ${c.score}/10`}${c.summary ? `, ${c.summary}` : ""}`,
    );
    if (!c.ok) for (const e of c.evidence.filter(Boolean).slice(0, 5)) out.push(`          - ${e}`);
  }
  if (r.notes.length) {
    out.push("Notes (not part of the gate):");
    for (const n of r.notes) out.push(`  - ${n}`);
  }
  return `${out.join("\n")}\n`;
}
