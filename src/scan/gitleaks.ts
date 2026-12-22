import { execFile } from "node:child_process";
import { access, constants, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, relative } from "node:path";
import type { SecretFinding } from "../core/index.js";
import type { FileIndex } from "./files.js";
import { type GitReader, SAFE_GIT_CONFIG } from "./git.js";
import {
  allowed,
  fingerprint,
  HISTORY_COMMITS,
  placeholderReason,
  SKIP_FILES,
  TEST_OR_FIXTURE_PATH,
} from "./secrets.js";

/**
 * Optional gitleaks pass for D1 [E39]: when a `gitleaks` binary is on PATH, it runs offline on the tree
 * and (unless the clone is partial) on history, always with `--redact`. Its findings are merged with the
 * built-in rules by file:line. Secret values are never read from its report: only rule, file, line,
 * column and commit. Absent binary: silent fallback to the built-in rules, said once in the report.
 */

/** `used`: gitleaks ran; `absent`: not on PATH; `skipped`: `--no-gitleaks`; `failed`: it ran and errored. */
export type GitleaksStatus = "used" | "absent" | "skipped" | "failed";

/** `false` = `--no-gitleaks`; a string = the binary to run (tests); undefined = look it up on PATH. */
export type GitleaksOption = boolean | string | undefined;

/** The fields we read from a gitleaks JSON report. `Secret`, `Match`, author and message are ignored. */
interface GitleaksLeak {
  RuleID?: string;
  File?: string;
  StartLine?: number;
  StartColumn?: number;
  EndColumn?: number;
  Commit?: string;
}

const TIMEOUT_MS = 120_000;

/** First executable `gitleaks` on PATH, or null. */
export async function findGitleaks(path = process.env.PATH ?? ""): Promise<string | null> {
  const names = process.platform === "win32" ? ["gitleaks.exe", "gitleaks"] : ["gitleaks"];
  for (const dir of path.split(delimiter).filter(Boolean))
    for (const n of names) {
      const p = join(dir, n);
      try {
        await access(p, constants.X_OK);
        return p;
      } catch {
        // not here
      }
    }
  return null;
}

/** The git that gitleaks runs gets the same hardening as ours, through GIT_CONFIG_* variables. */
const SAFE_GIT_ENV = {
  ...process.env,
  GIT_CONFIG_COUNT: String(SAFE_GIT_CONFIG.length),
  ...Object.fromEntries(
    SAFE_GIT_CONFIG.flatMap(([k, v], i) => [
      [`GIT_CONFIG_KEY_${i}`, k],
      [`GIT_CONFIG_VALUE_${i}`, v],
    ]),
  ),
};

function run(bin: string, args: string[], cwd: string): Promise<{ ok: boolean }> {
  return new Promise((resolve) => {
    execFile(bin, args, { cwd, env: SAFE_GIT_ENV, timeout: TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (err) =>
      resolve({ ok: !err }),
    );
  });
}

/** One `gitleaks detect` run; null when it failed or wrote no readable report. */
async function detect(bin: string, root: string, history: boolean): Promise<GitleaksLeak[] | null> {
  const dir = await mkdtemp(join(tmpdir(), "hx-gitleaks-"));
  const report = join(dir, "report.json");
  try {
    const args = [
      "detect",
      "--no-banner",
      "--redact",
      "--report-format",
      "json",
      "--report-path",
      report,
      "--exit-code",
      "0",
      "--source",
      ".",
      ...(history ? [`--log-opts=--max-count=${HISTORY_COMMITS} --no-textconv --no-ext-diff`] : ["--no-git"]),
    ];
    const { ok } = await run(bin, args, root);
    if (!ok) return null;
    const parsed: unknown = JSON.parse(await readFile(report, "utf8"));
    return Array.isArray(parsed) ? (parsed as GitleaksLeak[]) : null;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Repo-relative, forward slashes; null when outside the repo. */
function repoPath(root: string, file: string): string | null {
  const rel = (isAbsolute(file) ? relative(root, file) : file).replace(/\\/g, "/").replace(/^(\.\/)+/, "");
  return !rel || rel.startsWith("../") ? null : rel;
}

/**
 * Runs gitleaks per `opt` and maps its leaks to SecretFindings. Confidence follows the built-in logic:
 * test/fixture path or a placeholder-looking match → "review", otherwise "high". The matched text is read
 * from our own copy of the line (tree, or `git show` for history) only to test it and fingerprint it.
 */
export async function gitleaksSecrets(
  opt: GitleaksOption,
  root: string,
  files: FileIndex,
  read: (p: string) => Promise<string | null>,
  git: GitReader,
  allowlist: string[],
): Promise<{ status: GitleaksStatus; findings: SecretFinding[] }> {
  if (opt === false) return { status: "skipped", findings: [] };
  const bin = typeof opt === "string" ? opt : await findGitleaks();
  if (!bin) return { status: "absent", findings: [] };

  const tree = await detect(bin, root, false);
  if (!tree) return { status: "failed", findings: [] };
  const hist = git.hasCommits && !git.partialClone ? await detect(bin, root, true) : [];
  if (!hist) return { status: "failed", findings: [] };

  const indexed = new Set(files.all);
  const shown = new Map<string, Promise<string | null>>();
  const textAt = (path: string, commit: string | null): Promise<string | null> => {
    if (!commit) return read(path);
    const key = `${commit}:${path}`;
    let p = shown.get(key);
    if (!p) {
      p = git.run(["show", "--no-textconv", key]).then((s) => s || null);
      shown.set(key, p);
    }
    return p;
  };

  const out: SecretFinding[] = [];
  const seen = new Set<string>();
  const leaks = [...tree.map((l) => ({ l, history: false })), ...hist.map((l) => ({ l, history: true }))];
  for (const { l, history } of leaks) {
    const path = l.File ? repoPath(root, l.File) : null;
    const line = Number(l.StartLine);
    if (!path || !Number.isInteger(line) || line < 1 || SKIP_FILES.test(path)) continue;
    // Tree: same files as the built-in rules (gitignored and vendored files are not part of the repo).
    if (!history && !indexed.has(path)) continue;
    const key = `${path}:${line}`;
    if (seen.has(key)) continue;
    const commit = history && l.Commit ? l.Commit.slice(0, 7) : null;
    const ruleId = `gitleaks:${l.RuleID || "unknown"}`;
    const text = (await textAt(path, commit))?.split("\n")[line - 1] ?? "";
    const start = Math.max(0, (Number(l.StartColumn) || 1) - 1);
    const end = Number(l.EndColumn) || text.length;
    const match = text.slice(start, Math.max(start + 1, end));
    const fp = fingerprint(match.trim() ? match : `${ruleId}\0${path}\0${line}`);
    if (allowed(allowlist, path, fp)) continue;
    seen.add(key);
    const reason = TEST_OR_FIXTURE_PATH.test(path) ? "test path" : placeholderReason(match);
    out.push({
      ruleId,
      path,
      line,
      commit,
      fingerprint: fp,
      confidence: reason ? "review" : "high",
      ...(reason ? { reason } : {}),
    });
  }
  return { status: "used", findings: out };
}

/** Built-in findings plus gitleaks ones not already reported at the same file:line. */
export function mergeSecrets(builtin: SecretFinding[], extra: SecretFinding[]): SecretFinding[] {
  const at = new Set(builtin.map((s) => `${s.path}:${s.line}`));
  return [...builtin, ...extra.filter((s) => !at.has(`${s.path}:${s.line}`))].sort(
    (a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.ruleId.localeCompare(b.ruleId),
  );
}
