import { access, readdir } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import type { PortfolioReport, PortfolioRow, ScanReport } from "../core/index.js";
import { DEFAULT_FX } from "./cost.js";
import { newScanId, type ScanRunOptions, scan } from "./scan.js";
import { gradeOf } from "./score.js";

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** True when `dir` is itself a repo root (has `.git`). */
export const isRepoRoot = (dir: string) => exists(join(dir, ".git"));

/** Immediate subdirectories that are git repos, sorted. */
export async function findRepos(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
    if (await isRepoRoot(join(dir, e.name))) out.push(join(dir, e.name));
  }
  return out.sort();
}

export interface PortfolioOutcome {
  portfolio: PortfolioReport;
  reports: ScanReport[];
}

/** Scans each repo in turn and aggregates one row per repo. A repo that fails to scan gets an error row. */
export async function scanPortfolio(
  root: string,
  repos: string[],
  opts: ScanRunOptions & { onRepo?: (path: string, index: number, total: number) => void } = {},
): Promise<PortfolioOutcome> {
  const now = opts.now ?? new Date();
  const rows: PortfolioRow[] = [];
  const reports: ScanReport[] = [];
  for (const [i, path] of repos.entries()) {
    opts.onRepo?.(path, i, repos.length);
    try {
      const r = await scan(path, { ...opts, now });
      reports.push(r);
      const weakest = r.categories
        .filter((c) => c.score !== null)
        .sort((a, b) => (a.score as number) - (b.score as number))[0];
      rows.push({
        name: r.repo.name,
        path,
        score: r.overall.score,
        grade: r.overall.grade,
        caps: r.overall.capsApplied.map((c) => `${c.checkId}→${c.grade}`),
        weakestCategory: weakest?.category ?? null,
        tools: r.inventory.tools.map((t) => t.tool),
        activeAuthors90d: r.inventory.history.activeAuthors90d,
        commits90d: r.inventory.history.commits90d,
        scope: r.repo.scope,
      });
    } catch (err) {
      rows.push({
        name: basename(path),
        path,
        score: 0,
        grade: "F",
        caps: [],
        weakestCategory: null,
        tools: [],
        activeAuthors90d: 0,
        commits90d: 0,
        scope: "unknown",
        error: (err instanceof Error ? err.message : String(err)).slice(0, 200),
      });
    }
  }
  const ok = rows.filter((r) => !r.error);
  // Activity-weighted, like Larridin / Factory [E3, E5]; +1 so idle repos still count.
  const w = ok.reduce((n, r) => n + r.commits90d + 1, 0);
  const score = w
    ? Math.round((ok.reduce((n, r) => n + r.score * (r.commits90d + 1), 0) / w) * 10) / 10
    : null;
  return {
    reports,
    portfolio: {
      schemaVersion: 1,
      scanId: newScanId(`portfolio-${basename(resolve(root))}`, now),
      generatedAt: now.toISOString(),
      root: basename(resolve(root)),
      overall: score === null ? null : { score, grade: gradeOf(score) },
      rows,
      fx: opts.fx ?? DEFAULT_FX,
      activeAuthorsSum: ok.reduce((n, r) => n + r.activeAuthors90d, 0),
    },
  };
}
