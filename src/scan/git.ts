import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";

export interface GitCommitMeta {
  sha: string;
  date: string;
  body: string;
}

/** Read-only git access. Never takes locks, never runs hooks, never touches the network. */
export interface GitReader {
  /** False outside a repo, or when `root` sits inside a parent repo (e.g. a home-dir repo). */
  readonly available: boolean;
  /** False when the repo exists but has no commit yet. */
  readonly hasCommits: boolean;
  /**
   * Partial (e.g. `--filter=blob:none`) clone: old file contents are not local, and reading them would
   * fetch from the network. Content-based history reads (diffs, numstat) are skipped.
   */
  readonly partialClone: boolean;
  run(args: string[]): Promise<string>;
  log(args: string[]): Promise<string>;
  firstCommitOf(path: string): Promise<GitCommitMeta | null>;
  lastChangeOf(path: string): Promise<string | null>;
  headCommit(): Promise<string | null>;
  headDate(): Promise<Date | null>;
}

/**
 * GIT_NO_LAZY_FETCH (git ≥ 2.44) stops a partial clone from fetching missing objects; older git has no
 * switch, so callers also avoid blob-reading commands when `partialClone` is set. gc.auto=0 keeps git
 * from repacking the scanned repo.
 */
const ENV = {
  ...process.env,
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  GIT_NO_LAZY_FETCH: "1",
  LC_ALL: "C",
};

/**
 * Settings that let a repo's own `.git/config` run a command (fsmonitor, hooks, external diff) are
 * forced off, so scanning never executes anything from the scanned repo, even with a hostile
 * `.git` folder shipped in an archive. `textconv` drivers are disabled per command below.
 */
export const SAFE_GIT_CONFIG: [string, string][] = [
  ["core.fsmonitor", "false"],
  ["core.hooksPath", "/dev/null"],
  ["diff.external", ""],
];
const SAFE_FLAGS = SAFE_GIT_CONFIG.flatMap(([k, v]) => ["-c", `${k}=${v}`]);
/** Commands that can render diffs, and so could run a repo-configured textconv driver. */
const DIFF_COMMANDS = new Set(["log", "show", "diff"]);

function rawGit(cwd: string, args: string[]): Promise<{ ok: boolean; stdout: string }> {
  const [cmd, ...rest] = args;
  const safeArgs = cmd && DIFF_COMMANDS.has(cmd) ? [cmd, "--no-textconv", "--no-ext-diff", ...rest] : args;
  return new Promise((resolve) => {
    execFile(
      "git",
      [
        ...SAFE_FLAGS,
        "-c",
        "core.quotepath=off",
        "-c",
        "log.showSignature=false",
        "-c",
        "gc.auto=0",
        ...safeArgs,
      ],
      { cwd, env: ENV, maxBuffer: 256 * 1024 * 1024, timeout: 120_000 },
      (err, stdout) => resolve({ ok: !err, stdout: String(stdout ?? "") }),
    );
  });
}

export async function openGit(root: string): Promise<GitReader> {
  const top = await rawGit(root, ["rev-parse", "--show-toplevel"]);
  let available = false;
  if (top.ok) {
    const [a, b] = await Promise.all([realpath(top.stdout.trim()), realpath(root)]);
    available = a === b;
  }
  const hasCommits = available && (await rawGit(root, ["rev-parse", "--verify", "-q", "HEAD"])).ok;
  const partialClone =
    available &&
    ((await rawGit(root, ["config", "--get", "extensions.partialClone"])).stdout.trim() !== "" ||
      (await rawGit(root, ["config", "--get-regexp", "^remote\\..*\\.promisor$"])).stdout.includes("true"));
  const run = async (args: string[]) => {
    if (!available) return "";
    const r = await rawGit(root, args);
    return r.ok ? r.stdout : "";
  };
  const log = (args: string[]) => (hasCommits ? run(["log", "--no-color", ...args]) : Promise.resolve(""));
  return {
    available,
    hasCommits,
    partialClone,
    run,
    log,
    async firstCommitOf(path) {
      // --follow needs file contents for rename detection: not in a partial clone.
      const follow = partialClone ? [] : ["--follow"];
      const out = await log([...follow, "--diff-filter=A", "--format=%H%x00%cI%x00%B%x1e", "--", path]);
      const last = out
        .split("\x1e")
        .filter((s) => s.trim())
        .pop();
      if (!last) return null;
      const [sha = "", date = "", body = ""] = last.trim().split("\x00");
      return { sha, date, body };
    },
    async lastChangeOf(path) {
      const out = (await log(["-1", "--format=%cI", "--", path])).trim();
      return out || null;
    },
    async headCommit() {
      if (!hasCommits) return null;
      return (await run(["rev-parse", "HEAD"])).trim() || null;
    },
    async headDate() {
      const out = (await log(["-1", "--format=%cI"])).trim();
      return out ? new Date(out) : null;
    },
  };
}
