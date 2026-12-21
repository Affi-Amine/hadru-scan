import type {
  CategoryScore,
  Confidence,
  Grade,
  RiskWeight,
  ScanCategory,
  ScanFinding,
} from "../core/index.js";

/**
 * Category weights v1. [opinion] informed by evidence strength, not yet calibrated against `hx eval`:
 * docs/research/scan-scorecard.md §2.2 and recommendation 12.
 */
export const CATEGORY_WEIGHTS: Record<ScanCategory, number> = {
  verification: 30,
  legibility: 15,
  context: 10,
  guardrails: 20,
  governance: 15,
  cost: 10,
};

export const CATEGORY_ORDER: ScanCategory[] = [
  "verification",
  "legibility",
  "context",
  "guardrails",
  "governance",
  "cost",
];

/** OpenSSF Scorecard risk weights [E43]. */
export const RISK_POINTS: Record<RiskWeight, number> = { critical: 10, high: 7.5, medium: 5, low: 2.5 };

/** SecurityScorecard bands [E44]: A ≥ 90, B 80–89, C 70–79, D 60–69, F < 60. */
export function gradeOf(score: number): Grade {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

/** Highest score a capped grade allows. */
export const GRADE_CEILING: Record<Grade, number> = { A: 100, B: 89, C: 79, D: 69, F: 59 };

const round1 = (n: number) => Math.round(n * 10) / 10;

function confidenceOf(findings: ScanFinding[]): Confidence {
  const applicable = findings.filter((f) => f.score !== null);
  if (applicable.some((f) => f.confidence === "measured")) return "measured";
  if (applicable.length && applicable.every((f) => f.confidence === "inferred")) return "inferred";
  return "detected";
}

export interface Scored {
  categories: CategoryScore[];
  overall: {
    score: number;
    uncappedScore: number;
    grade: Grade;
    confidence: Confidence;
    capsApplied: { checkId: string; grade: Grade }[];
  };
}

/**
 * Category = 10 × Σ(score × risk) / Σ(risk) over applicable checks; overall = weighted mean of applicable
 * categories (re-normalised when a category is all n/a); then caps (docs/research/scan-scorecard.md §2.1).
 */
export function scoreFindings(findings: ScanFinding[]): Scored {
  const categories: CategoryScore[] = CATEGORY_ORDER.map((category) => {
    const fs = findings.filter((f) => f.category === category);
    const applicable = fs.filter((f) => f.score !== null);
    const w = applicable.reduce((n, f) => n + RISK_POINTS[f.risk], 0);
    const score = w
      ? round1((10 * applicable.reduce((n, f) => n + (f.score as number) * RISK_POINTS[f.risk], 0)) / w)
      : null;
    return {
      category,
      weight: CATEGORY_WEIGHTS[category],
      score,
      grade: score === null ? null : gradeOf(score),
      confidence: confidenceOf(fs),
    };
  });
  const scoredCats = categories.filter((c) => c.score !== null);
  const totalWeight = scoredCats.reduce((n, c) => n + c.weight, 0);
  const uncapped = totalWeight
    ? round1(scoredCats.reduce((n, c) => n + (c.score as number) * c.weight, 0) / totalWeight)
    : 0;

  const capsApplied = findings
    .filter((f) => f.capsGradeAt && f.status === "fail")
    .map((f) => ({ checkId: f.checkId, grade: f.capsGradeAt as Grade }));
  const ceiling = Math.min(100, ...capsApplied.map((c) => GRADE_CEILING[c.grade]));
  const score = Math.min(uncapped, ceiling);
  return {
    categories,
    overall: {
      score,
      uncappedScore: uncapped,
      grade: gradeOf(score),
      confidence: confidenceOf(findings),
      capsApplied,
    },
  };
}

/** Overall points gained if `checkId` were fixed (score 10, cap lifted). */
export function pointsIfFixed(findings: ScanFinding[], checkId: string): number {
  const before = scoreFindings(findings).overall.score;
  const after = scoreFindings(
    findings.map((f) =>
      f.checkId === checkId ? { ...f, score: 10, status: "pass" as const, capsGradeAt: undefined } : f,
    ),
  ).overall.score;
  return round1(after - before);
}
