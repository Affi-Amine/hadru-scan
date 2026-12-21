import { z } from "zod";

// Schemas for `hx scan` (milestone M1). Design: docs/research/scan-scorecard.md §4.2.
// Name clash: eval graders already use `CheckResult`, so scan uses `ScanFinding`.

export const ScanCategory = z.enum([
  "verification",
  "legibility",
  "context",
  "guardrails",
  "governance",
  "cost",
]);
export type ScanCategory = z.infer<typeof ScanCategory>;

/** OpenSSF Scorecard risk weights: critical 10, high 7.5, medium 5, low 2.5. */
export const RiskWeight = z.enum(["critical", "high", "medium", "low"]);
export type RiskWeight = z.infer<typeof RiskWeight>;

/**
 * measured = we ran it (`--exec`); detected = file/config evidence; inferred = heuristic;
 * declared = taken from the CTO's answers file (`--answers`), not seen in the repo.
 */
export const Confidence = z.enum(["measured", "detected", "inferred", "declared"]);
export type Confidence = z.infer<typeof Confidence>;

export const Grade = z.enum(["A", "B", "C", "D", "F"]);
export type Grade = z.infer<typeof Grade>;

export const RepoScope = z.enum(["client-restricted", "internal", "open-source", "unknown"]);
export type RepoScope = z.infer<typeof RepoScope>;

export const Bilingual = z.object({ fr: z.string(), en: z.string() });
export type Bilingual = z.infer<typeof Bilingual>;

/**
 * `.hx/policy.yaml`: a tiny client-owned marker file. `scope` drives the governance checks (E4–E6);
 * `allowlist.secrets` holds secret fingerprints or path prefixes the client has reviewed.
 */
export const HxPolicy = z.object({
  scope: z.enum(["client-restricted", "internal", "open-source"]),
  /** Whether AI-assisted commits must carry a trailer. Checked by E6. */
  attribution: z.enum(["required", "forbidden", "optional"]).optional(),
  allowlist: z.object({ secrets: z.array(z.string()).default([]) }).default({ secrets: [] }),
});
export type HxPolicy = z.infer<typeof HxPolicy>;

/** USD→TND rate used for cost estimates. Always printed with its date and source. */
export const FxRate = z.object({ tndPerUsd: z.number().positive(), date: z.string(), source: z.string() });
export type FxRate = z.infer<typeof FxRate>;

/** How an AI tool is paid for. Personal accounts and free tiers are outside company control. */
export const AiBilling = z.enum(["company", "personal", "free", "unknown"]);
export type AiBilling = z.infer<typeof AiBilling>;

/** Whether a client contract restricts or regulates AI use. */
export const ClientAiClause = z.enum(["none", "disclosure", "prior-approval", "banned", "unknown"]);
export type ClientAiClause = z.infer<typeof ClientAiClause>;

export const YesNoUnknown = z.enum(["yes", "no", "unknown"]);
export type YesNoUnknown = z.infer<typeof YesNoUnknown>;

/**
 * `--answers answers.yaml`: what a repo scan cannot see, declared by the CTO. Every field may be left
 * empty (YAML `null`); an empty field counts as not answered. Findings built from these answers carry
 * `confidence: "declared"`.
 */
export const ScanAnswers = z.object({
  /** Developers in the company (replaces the git-author estimate in the cost section). */
  teamSize: z.number().int().positive().nullish(),
  /** AI tools in use and how each is paid. */
  aiTools: z
    .array(
      z.object({
        tool: z.string().min(1),
        billing: AiBilling.default("unknown"),
        /** People using it, if known. */
        users: z.number().int().positive().nullish(),
      }),
    )
    .nullish(),
  /** Whether any client contract restricts or regulates AI use. */
  clientAiClause: ClientAiClause.nullish(),
  /** Whether code or client data may be sent to US AI providers. */
  usDataTransfer: YesNoUnknown.nullish(),
  /** Current monthly AI spend in TND, if known. */
  monthlySpendTnd: z.number().nonnegative().nullish(),
});
export type ScanAnswers = z.infer<typeof ScanAnswers>;

export type AnswerKey = keyof ScanAnswers;

/** The questionnaire, in report order. Used by `hx scan init-answers` and the "can't see" box. */
export const ANSWER_QUESTIONS: { key: AnswerKey; question: Bilingual; hint: Bilingual }[] = [
  {
    key: "teamSize",
    question: {
      fr: "Combien de développeurs compte l'équipe ?",
      en: "How many developers are on the team?",
    },
    hint: { fr: "remplace le comptage des auteurs git", en: "replaces counting git authors" },
  },
  {
    key: "aiTools",
    question: {
      fr: "Quels outils IA sont utilisés, et comment sont-ils payés ?",
      en: "Which AI tools are used, and how are they paid for?",
    },
    hint: {
      fr: "sièges société, comptes personnels ou offres gratuites",
      en: "company seats, personal accounts or free tiers",
    },
  },
  {
    key: "clientAiClause",
    question: {
      fr: "Un contrat client restreint-il ou encadre-t-il l'usage de l'IA ?",
      en: "Does any client contract restrict or regulate AI use?",
    },
    hint: {
      fr: "aucun / déclaration exigée / accord préalable / interdit / ne sait pas",
      en: "none / disclosure required / prior approval / banned / don't know",
    },
  },
  {
    key: "usDataTransfer",
    question: {
      fr: "Le code ou les données clients peuvent-ils être envoyés à des fournisseurs IA américains ?",
      en: "May code or client data be sent to US AI providers?",
    },
    hint: { fr: "oui / non / ne sait pas", en: "yes / no / don't know" },
  },
  {
    key: "monthlySpendTnd",
    question: {
      fr: "Dépense IA mensuelle actuelle, si connue (TND) ?",
      en: "Current monthly AI spend, if known (TND)?",
    },
    hint: {
      fr: "comparée à l'estimation et au plafond carte",
      en: "compared with the estimate and the card cap",
    },
  },
];

/** True when the answer for `key` was given (not empty). "unknown" (don't know) counts as an answer. */
export function isAnswered(a: ScanAnswers | null | undefined, key: AnswerKey): boolean {
  const v = a?.[key];
  if (v === null || v === undefined) return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

export const ScanOptions = z.object({
  /** Run the detected test command in an isolated copy (A6). Off by default. */
  exec: z.boolean().default(false),
  /** Read the developer's own ~/.claude, ~/.codex. Not implemented yet (TODO M1.1). */
  machine: z.boolean().default(false),
  lang: z.enum(["fr", "en"]).default("fr"),
  fx: FxRate,
});
export type ScanOptions = z.infer<typeof ScanOptions>;

/** Never contains file contents or secret values. */
export const Evidence = z.object({
  /** Repo-relative. */
  path: z.string().optional(),
  line: z.number().int().positive().optional(),
  metric: z.object({ name: z.string(), value: z.number(), unit: z.string().optional() }).optional(),
  /** e.g. sha256 prefix of a secret value. */
  fingerprint: z.string().optional(),
  /** Short, non-sensitive text (rule id, command name, commit sha). */
  note: z.string().optional(),
});
export type Evidence = z.infer<typeof Evidence>;

export const RuleMeta = z.object({ since: z.string(), sourceUrl: z.url(), sourceDate: z.string() });
export type RuleMeta = z.infer<typeof RuleMeta>;

export const FindingStatus = z.enum(["pass", "partial", "fail", "n/a", "error"]);
export type FindingStatus = z.infer<typeof FindingStatus>;

export const ScanFinding = z.object({
  /** "C2" */
  checkId: z.string(),
  category: ScanCategory,
  risk: RiskWeight,
  title: Bilingual,
  status: FindingStatus,
  /** 0–10; null when n/a or error. */
  score: z.number().min(0).max(10).nullable(),
  confidence: Confidence,
  /** One short line explaining the score. */
  summary: Bilingual.optional(),
  evidence: z.array(Evidence).default([]),
  capsGradeAt: Grade.optional(),
  /**
   * What the check took for granted because it cannot be seen offline (e.g. "Jenkins builds PRs").
   * Shown as "supposé / assumed" in the finding detail and in the scorecard's assumptions line.
   */
  assumptions: z.array(Bilingual).optional(),
  rule: RuleMeta,
});
export type ScanFinding = z.infer<typeof ScanFinding>;

export const AiTool = z.enum([
  "claude-code",
  "codex",
  "copilot",
  "cursor",
  "gemini",
  "aider",
  "windsurf",
  "other",
]);
export type AiTool = z.infer<typeof AiTool>;

export const ToolDetection = z.object({
  tool: AiTool,
  files: z.array(z.string()),
  ciBots: z.array(z.string()).default([]),
  aiMarkedCommits90d: z.number().int().nonnegative(),
});
export type ToolDetection = z.infer<typeof ToolDetection>;

export const McpServerInfo = z.object({
  name: z.string(),
  configPath: z.string(),
  transport: z.enum(["stdio", "http", "sse", "unknown"]),
  pinned: z.boolean(),
  literalSecretsInEnv: z.number().int().nonnegative(),
});
export type McpServerInfo = z.infer<typeof McpServerInfo>;

export const ContextFileInfo = z.object({
  path: z.string(),
  lines: z.number().int().nonnegative(),
  /** chars / 4, labelled as an estimate. */
  estTokens: z.number().int().nonnegative(),
  /** ISO date of the last commit touching the file; null outside git. */
  lastChanged: z.string().nullable(),
});
export type ContextFileInfo = z.infer<typeof ContextFileInfo>;

/** Aggregates only: identities are hashed in memory and never stored. */
export const HistoryStats = z.object({
  available: z.boolean(),
  /** The 90-day window ends at the HEAD commit date, so a re-scan of the same commit is identical. */
  windowEnd: z.string().nullable(),
  commits90d: z.number().int().nonnegative(),
  aiMarkedCommits90d: z.number().int().nonnegative(),
  activeAuthors90d: z.number().int().nonnegative(),
  /** Human authors with at least 3 commits in the window: the basis of a team-size estimate. */
  regularAuthors90d: z.number().int().nonnegative().default(0),
  /** Human authors with exactly one commit in the window (drive-by contributors). */
  singleCommitAuthors90d: z.number().int().nonnegative().default(0),
  aiAuthors90d: z.number().int().nonnegative(),
});
export type HistoryStats = z.infer<typeof HistoryStats>;

export const PriceBand = z.object({
  id: z.string(),
  label: Bilingual,
  usdPerDevMonth: z.tuple([z.number(), z.number()]),
  sourceUrl: z.url(),
  sourceDate: z.string(),
});
export type PriceBand = z.infer<typeof PriceBand>;

export const CostScenario = PriceBand.extend({
  tndPerYear: z.tuple([z.number(), z.number()]),
  /** tndPerYear / card cap. */
  capMultiple: z.tuple([z.number(), z.number()]),
});
export type CostScenario = z.infer<typeof CostScenario>;

export const CostEstimate = z.object({
  activeAuthors90d: z.number().int().nonnegative(),
  /** Headcount the scenarios are computed for; 0 when the cost is not estimated. */
  teamSize: z.number().int().nonnegative().default(0),
  /**
   * `flag` = `--team-size`; `declared` = answers file; `git-estimate` = authors with ≥ 3 commits in
   * 90 days; `none` = not estimated.
   */
  teamSizeSource: z.enum(["flag", "declared", "git-estimate", "none"]).default("none"),
  /** Set when the repo looks open source and no `--team-size` was given: contributors are not employees. */
  openSource: z
    .object({ reasons: z.array(z.string()) })
    .nullable()
    .default(null),
  adoptionShareLowerBound: z.number().min(0).max(1).nullable(),
  fx: FxRate,
  cardCapTnd: z.number(),
  cardCapSource: z.string(),
  scenarios: z.array(CostScenario),
  localUsage: z.object({ tool: z.string(), days: z.number(), usdEstimated: z.number() }).array().optional(),
  /** Spend declared in the answers file, compared with the card cap and the typical agentic band. */
  declaredSpend: z
    .object({
      tndPerMonth: z.number().nonnegative(),
      tndPerYear: z.number().nonnegative(),
      capMultiple: z.number().nonnegative(),
      /** Where the declared spend sits against the typical agentic band for the team; null without a team size. */
      vsTypical: z.enum(["below", "within", "above"]).nullable(),
    })
    .nullable()
    .default(null),
});
export type CostEstimate = z.infer<typeof CostEstimate>;

export const Fix = z.object({
  id: z.string(),
  checkIds: z.array(z.string()),
  category: ScanCategory,
  title: Bilingual,
  /** verb + object + location */
  action: Bilingual,
  paths: z.array(z.string()),
  effortHours: z.tuple([z.number(), z.number()]),
  /** Recomputed by the scorer, never hard-coded. */
  pointsGained: z.number(),
  removesCap: z.boolean().default(false),
  measureWithEval: z.boolean().default(false),
});
export type Fix = z.infer<typeof Fix>;

export const CategoryScore = z.object({
  category: ScanCategory,
  weight: z.number(),
  score: z.number().nullable(),
  grade: Grade.nullable(),
  confidence: Confidence,
});
export type CategoryScore = z.infer<typeof CategoryScore>;

export const SecretFinding = z.object({
  ruleId: z.string(),
  path: z.string(),
  line: z.number().int().positive(),
  /** Short sha of the commit for history-only findings; null when in the working tree. */
  commit: z.string().nullable(),
  /** sha256 prefix of the value. The value itself is never stored. */
  fingerprint: z.string(),
  /**
   * `high`: strong format, outside test/fixture paths; only these may cap the grade.
   * `review`: test or fixture path, example value or dev default; listed as "to review", not scored.
   */
  confidence: z.enum(["high", "review"]).default("high"),
  /** Why the confidence was lowered (e.g. "test path"). */
  reason: z.string().optional(),
});
export type SecretFinding = z.infer<typeof SecretFinding>;

export const ScanReport = z.object({
  schemaVersion: z.literal(1),
  scanId: z.string(),
  generatedAt: z.iso.datetime(),
  hxVersion: z.string(),
  rulePack: z.object({ version: z.string(), date: z.string() }),
  repo: z.object({
    name: z.string(),
    /** "none" when the repo has no commit or is not a git repo. */
    headCommit: z.string(),
    git: z.boolean(),
    scope: RepoScope,
    languages: z.record(z.string(), z.number()),
  }),
  options: z.object({ exec: z.boolean(), machine: z.boolean(), lang: z.enum(["fr", "en"]) }),
  overall: z.object({
    score: z.number(),
    /** Before caps. */
    uncappedScore: z.number(),
    grade: Grade,
    confidence: Confidence,
    capsApplied: z.array(z.object({ checkId: z.string(), grade: Grade })),
  }),
  categories: z.array(CategoryScore),
  findings: z.array(ScanFinding),
  inventory: z.object({
    tools: z.array(ToolDetection),
    contextFiles: z.array(ContextFileInfo),
    mcpServers: z.array(McpServerInfo),
    history: HistoryStats,
    secrets: z.array(SecretFinding),
  }),
  cost: CostEstimate,
  topFixes: z.array(Fix).max(3),
  /** The answers file given with `--answers`, as validated; null when none was given. */
  answers: ScanAnswers.nullable().default(null),
});
export type ScanReport = z.infer<typeof ScanReport>;

export const PortfolioRow = z.object({
  name: z.string(),
  path: z.string(),
  score: z.number(),
  grade: Grade,
  caps: z.array(z.string()),
  weakestCategory: ScanCategory.nullable(),
  tools: z.array(AiTool),
  activeAuthors90d: z.number().int().nonnegative(),
  commits90d: z.number().int().nonnegative(),
  scope: RepoScope,
  /** Set when this repo could not be scanned. */
  error: z.string().optional(),
});
export type PortfolioRow = z.infer<typeof PortfolioRow>;

export const PortfolioReport = z.object({
  schemaVersion: z.literal(1),
  scanId: z.string(),
  generatedAt: z.iso.datetime(),
  root: z.string(),
  /** Mean of repo scores weighted by commits in the last 90 days (+1 so idle repos still count). */
  overall: z.object({ score: z.number(), grade: Grade }).nullable(),
  rows: z.array(PortfolioRow),
  fx: FxRate,
  /** Sum of active authors across repos; people working on several repos are counted more than once. */
  activeAuthorsSum: z.number().int().nonnegative(),
});
export type PortfolioReport = z.infer<typeof PortfolioReport>;
