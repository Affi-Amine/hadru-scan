import { open, readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { GitReader } from "./git.js";
import { globToRegExp, patternLines } from "./glob.js";

/** Hard cap so a scan of a huge monorepo stays bounded. */
export const MAX_FILES = 50_000;

const ALWAYS_SKIP = new Set([
  ".git",
  "node_modules",
  ".hx",
  ".venv",
  "venv",
  "__pycache__",
  ".next",
  ".turbo",
  ".cache",
  ".pnpm-store",
]);

export interface FileIndex {
  /** Sorted repo-relative paths (forward slashes). */
  readonly all: readonly string[];
  /** True when the index hit MAX_FILES. */
  readonly truncated: boolean;
  /** Paths matching a glob (gitignore syntax). */
  list(glob?: string): string[];
  exists(path: string): boolean;
  /** True if `dir` is a directory prefix of an indexed file. */
  isDir(dir: string): boolean;
}

function makeIndex(paths: string[], truncated: boolean): FileIndex {
  const all = [...new Set(paths)].sort();
  const set = new Set(all);
  const dirs = new Set<string>();
  for (const p of all) {
    const parts = p.split("/");
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  return {
    all,
    truncated,
    list: (glob) => {
      if (!glob) return [...all];
      const re = globToRegExp(glob);
      return all.filter((p) => re.test(p));
    },
    exists: (p) => set.has(p.replace(/^\.\//, "")) || dirs.has(p.replace(/^\.\//, "").replace(/\/$/, "")),
    isDir: (d) => dirs.has(d.replace(/^\.\//, "").replace(/\/$/, "")),
  };
}

async function walk(root: string): Promise<{ paths: string[]; truncated: boolean }> {
  let ignore: RegExp[] = [];
  try {
    ignore = patternLines(await readFile(join(root, ".gitignore"), "utf8")).map(globToRegExp);
  } catch {
    // no .gitignore
  }
  const paths: string[] = [];
  let truncated = false;
  async function visit(rel: string): Promise<void> {
    if (truncated) return;
    let entries: import("node:fs").Dirent[];
    try {
      entries = await readdir(join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (ALWAYS_SKIP.has(e.name) || ignore.some((re) => re.test(p))) continue;
      if (e.isDirectory()) await visit(p);
      else if (e.isFile() || e.isSymbolicLink()) {
        if (paths.length >= MAX_FILES) {
          truncated = true;
          return;
        }
        paths.push(p);
      }
    }
  }
  await visit("");
  return { paths, truncated };
}

/**
 * Tracked plus untracked-but-not-ignored files when `root` is a git repo, else a directory walk
 * honouring the root `.gitignore`. Deleted-but-tracked files are dropped.
 */
export async function buildFileIndex(root: string, git: GitReader): Promise<FileIndex> {
  if (!git.available) {
    const { paths, truncated } = await walk(root);
    return makeIndex(paths, truncated);
  }
  const out = await git.run(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  let paths = out.split("\0").filter((p) => p && !p.split("/").some((seg) => ALWAYS_SKIP.has(seg)));
  const deleted = new Set((await git.run(["ls-files", "-z", "--deleted"])).split("\0").filter(Boolean));
  paths = paths.filter((p) => !deleted.has(p));
  const truncated = paths.length > MAX_FILES;
  return makeIndex(truncated ? paths.slice(0, MAX_FILES) : paths, truncated);
}

/** Reads a repo file as UTF-8, capped; null if missing, too big to matter, or binary. */
export async function readCapped(root: string, path: string, maxBytes = 1024 * 1024): Promise<string | null> {
  const full = join(root, path);
  try {
    const s = await stat(full);
    if (!s.isFile()) return null;
    const fh = await open(full, "r");
    let slice: Buffer;
    try {
      const buf = Buffer.alloc(Math.min(s.size, maxBytes));
      const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
      slice = buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
    if (slice.includes(0)) return null;
    return slice.toString("utf8");
  } catch {
    return null;
  }
}
