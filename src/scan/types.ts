import type {
  Bilingual,
  Confidence,
  Evidence,
  FxRate,
  Grade,
  HxPolicy,
  RiskWeight,
  RuleMeta,
  ScanAnswers,
  ScanCategory,
  ScanFinding,
  SecretFinding,
  ToolDetection,
} from "../core/index.js";
import type { TeamSize } from "./cost.js";
import type { Workflow } from "./detectors/ci.js";
import type { ContextFile } from "./detectors/context-files.js";
import type { HistoryFacts } from "./detectors/history.js";
import type { McpFacts } from "./detectors/mcp.js";
import type { FileIndex } from "./files.js";
import type { GitReader } from "./git.js";
import type { GitleaksStatus } from "./gitleaks.js";
import type { DetectedManifests } from "./manifests.js";

/**
 * Runs a repo command for `--exec`. Injected by apps/cli (isolated copy + process runner from @hx/eval),
 * so packages/scan never imports packages/eval (docs/research/scan-scorecard.md §4.1).
 */
export interface CommandRunner {
  run(
    cmd: string,
    opts: { cwd: string; timeoutSec: number; setup?: string[] },
  ): Promise<{ exitCode: number | null; durationMs: number; timedOut: boolean }>;
}

/** Shared analyses computed once per scan; checks read from here. */
export interface ScanFacts {
  policy: HxPolicy | null;
  /** Set when `.hx/policy.yaml` exists but is invalid. */
  policyError: string | null;
  tools: ToolDetection[];
  history: HistoryFacts;
  contextFiles: ContextFile[];
  mcp: McpFacts;
  workflows: Workflow[];
  secrets: SecretFinding[];
  /** Whether gitleaks added to the built-in secret rules (D1). */
  gitleaks: GitleaksStatus;
  /** language → number of source files. */
  languages: Record<string, number>;
  sourceFiles: string[];
  /** Headcount for the cost section: `--team-size`, else an estimate from git, else none (open source). */
  team: TeamSize;
  /** Committed Claude settings, parsed; null when absent or unreadable. */
  claudeSettings: { path: string; json: Record<string, unknown> } | null;
  /** `--answers`: declared by the CTO, not seen in the repo. Findings using it say `confidence: "declared"`. */
  answers: ScanAnswers | null;
}

export interface ScanContext {
  root: string;
  files: FileIndex;
  /** Capped read of a repo file. Contents are never logged or stored. */
  read(path: string, maxBytes?: number): Promise<string | null>;
  git: GitReader;
  manifests: DetectedManifests;
  options: { exec: boolean; machine: boolean; now: Date; fx: FxRate; teamSize?: number };
  runner?: CommandRunner;
  facts: ScanFacts;
}

export type CheckOutcome = Pick<ScanFinding, "status" | "score" | "confidence" | "evidence"> & {
  summary?: Bilingual;
  capsGradeAt?: Grade;
  /** Things taken for granted to reach this score (rendered as "supposé / assumed"). */
  assumptions?: Bilingual[];
};

export interface ScanCheck {
  id: string;
  category: ScanCategory;
  risk: RiskWeight;
  title: Bilingual;
  requires?: ("exec" | "machine")[];
  rule: RuleMeta;
  run(ctx: ScanContext): Promise<CheckOutcome>;
}

const clamp = (n: number) => Math.max(0, Math.min(10, Math.round(n * 10) / 10));

/** Builds an outcome; status follows the score (10 pass, 0 fail, between partial). */
export function scored(
  score: number,
  opts: {
    evidence?: Evidence[];
    confidence?: Confidence;
    summary?: Bilingual;
    capsGradeAt?: Grade;
    assumptions?: Bilingual[];
  } = {},
): CheckOutcome {
  const s = clamp(score);
  return {
    status: s >= 10 ? "pass" : s <= 0 ? "fail" : "partial",
    score: s,
    confidence: opts.confidence ?? "detected",
    evidence: opts.evidence ?? [],
    ...(opts.summary ? { summary: opts.summary } : {}),
    ...(opts.capsGradeAt ? { capsGradeAt: opts.capsGradeAt } : {}),
    ...(opts.assumptions?.length ? { assumptions: opts.assumptions } : {}),
  };
}

export function notApplicable(summary: Bilingual, evidence: Evidence[] = []): CheckOutcome {
  return { status: "n/a", score: null, confidence: "detected", evidence, summary };
}

export const t = (fr: string, en: string): Bilingual => ({ fr, en });
