import { basename, resolve } from "node:path";
import { type FxRate, type ScanAnswers, type ScanFinding, ScanReport } from "../core/index.js";
import { ALL_CHECKS } from "./checks/index.js";
import { buildContext } from "./context.js";
import { DEFAULT_FX, estimateCost } from "./cost.js";
import { pickTopFixes } from "./fixes.js";
import type { GitReader } from "./git.js";
import type { GitleaksOption } from "./gitleaks.js";
import { HX_VERSION, RULE_PACK } from "./rules.js";
import { scoreFindings } from "./score.js";
import type { CommandRunner, ScanCheck } from "./types.js";

export interface ScanRunOptions {
  exec?: boolean;
  /** Not implemented yet (TODO M1.1); accepted so callers can pass it. */
  machine?: boolean;
  lang?: "fr" | "en";
  fx?: FxRate;
  /** Timestamp used for `generatedAt` and `scanId` only; scores never depend on it. */
  now?: Date;
  /** Required for `--exec`. */
  runner?: CommandRunner;
  /** `--team-size`: headcount for the cost section; takes precedence over git authors. */
  teamSize?: number;
  /** `--answers`: what the repo cannot show (team size, billing, client clauses, spend). */
  answers?: ScanAnswers | null;
  /** `false` = `--no-gitleaks`; a path runs that binary; default: `gitleaks` on PATH when present. */
  gitleaks?: GitleaksOption;
  checks?: ScanCheck[];
}

export function slug(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "repo";
}

export function newScanId(name: string, now = new Date()): string {
  const iso = now.toISOString().replace(/[-:]/g, "");
  return `${iso.slice(0, 8)}-${iso.slice(9, 15)}-${slug(name)}`;
}

/**
 * The name the report carries: `owner/repo` from the origin remote when there is one, so a scorecard is
 * labelled with the project rather than with the directory it happened to be cloned into (automated scans clone
 * into a mktemp directory, which used to title every report `AI agent readiness: scan-Pt2GpEJB`).
 */
export async function repoLabel(git: Pick<GitReader, "run">, root: string): Promise<string> {
  try {
    const url = (await git.run(["config", "--get", "remote.origin.url"])).trim().replace(/\.git$/, "");
    const parts = url.split(/[/:]/).filter(Boolean);
    const label = parts.slice(-2).join("/");
    if (parts.length >= 2 && /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(label)) return label;
  } catch {
    // No remote, not a repo, or git missing: fall back to the directory name.
  }
  return basename(root);
}

/** Scans one repo: reads files and git only, unless `exec` (then the injected runner runs tests in a copy). */
export async function scan(rootPath: string, opts: ScanRunOptions = {}): Promise<ScanReport> {
  const root = resolve(rootPath);
  const now = opts.now ?? new Date();
  const fx = opts.fx ?? DEFAULT_FX;
  const ctx = await buildContext(root, {
    exec: opts.exec,
    machine: opts.machine,
    now,
    runner: opts.runner,
    fx,
    teamSize: opts.teamSize,
    answers: opts.answers,
    gitleaks: opts.gitleaks,
  });

  const findings: ScanFinding[] = [];
  for (const check of opts.checks ?? ALL_CHECKS) {
    let outcome: Awaited<ReturnType<ScanCheck["run"]>>;
    try {
      outcome = await check.run(ctx);
    } catch (err) {
      outcome = {
        status: "error",
        score: null,
        confidence: "detected",
        evidence: [{ note: (err instanceof Error ? err.message : String(err)).slice(0, 200) }],
      };
    }
    findings.push({
      checkId: check.id,
      category: check.category,
      risk: check.risk,
      title: check.title,
      rule: check.rule,
      ...outcome,
    });
  }

  const { categories, overall } = scoreFindings(findings);
  const contextFiles = [];
  for (const f of ctx.facts.contextFiles) {
    const last = await ctx.git.lastChangeOf(f.path);
    contextFiles.push({
      path: f.path,
      lines: f.lines,
      estTokens: f.estTokens,
      lastChanged: last ? last.slice(0, 10) : null,
    });
  }
  const name = await repoLabel(ctx.git, root);
  return ScanReport.parse({
    schemaVersion: 1,
    scanId: newScanId(name, now),
    generatedAt: now.toISOString(),
    hxVersion: HX_VERSION,
    rulePack: { ...RULE_PACK },
    repo: {
      name,
      headCommit: (await ctx.git.headCommit()) ?? "none",
      git: ctx.git.available,
      scope: ctx.facts.policy?.scope ?? "unknown",
      languages: ctx.facts.languages,
    },
    options: { exec: ctx.options.exec, machine: ctx.options.machine, lang: opts.lang ?? "fr" },
    overall,
    categories,
    findings,
    inventory: {
      tools: ctx.facts.tools,
      contextFiles,
      mcpServers: ctx.facts.mcp.servers,
      history: ctx.facts.history.stats,
      secrets: ctx.facts.secrets,
    },
    cost: estimateCost(ctx.facts.history.stats, fx, ctx.facts.team, undefined, opts.answers?.monthlySpendTnd),
    topFixes: pickTopFixes(findings),
    answers: opts.answers ?? null,
  });
}
