import type { CostEstimate, FxRate, HistoryStats, PriceBand } from "../core/index.js";

/**
 * Dated price bands, USD per developer per month (docs/research/scan-scorecard.md §2.4).
 * Ranges, never a single number: spend varies from $19 to over $3,000 [E30–E32, E41].
 */
export const PRICE_BANDS: PriceBand[] = [
  {
    id: "copilot-business",
    label: { fr: "Sièges seuls (Copilot Business)", en: "Seats only (Copilot Business)" },
    usdPerDevMonth: [19, 19],
    sourceUrl:
      "https://github.blog/news-insights/company-news/github-copilot-is-moving-to-usage-based-billing/",
    sourceDate: "2026-04-27",
  },
  {
    id: "agentic-typical",
    label: { fr: "Agentique, typique (moyenne Claude Code)", en: "Agentic, typical (Claude Code average)" },
    usdPerDevMonth: [150, 250],
    sourceUrl: "https://code.claude.com/docs/en/costs",
    sourceDate: "2026-10-28",
  },
  {
    id: "agentic-gartner",
    label: { fr: "Agentique, bande Gartner la plus fréquente", en: "Agentic, Gartner's most common band" },
    usdPerDevMonth: [200, 500],
    sourceUrl:
      "https://www.theregister.com/ai-and-ml/2026/06/24/ai-coding-agents-could-soon-cost-more-than-the-developers-using-them/5260864",
    sourceDate: "2026-06-24",
  },
  {
    id: "heavy",
    label: { fr: "Usage intensif (anecdotique)", en: "Heavy users (anecdotal)" },
    usdPerDevMonth: [1000, 1000],
    sourceUrl: "https://newsletter.pragmaticengineer.com/p/whats-the-roi-of-software-engineers",
    sourceDate: "2026-10-20",
  },
];

/** Band used to score F5. */
export const SCORING_BAND = "agentic-typical";

/** Company foreign-card cap. Tunisian Central Bank (BCT) Circ. 2016-09; re-verify before relying on it. */
export const CARD_CAP_TND = 10_000;
export const CARD_CAP_SOURCE = "BCT Circ. 2016-09, to re-verify";

/** BCT rate via press, 2026-10-22 [E40]. Used when `--usd-tnd` is not given. */
export const DEFAULT_FX: FxRate = { tndPerUsd: 2.9911, date: "2026-10-22", source: "BCT via La Presse" };

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;

/** Headcount the cost is computed for, and why. */
export interface TeamSize {
  n: number;
  source: "flag" | "declared" | "git-estimate" | "none";
  /** Open-source signals; when set without `--team-size`, the cost is not estimated. */
  openSource: { reasons: string[] } | null;
}

// [opinion] Open-source contributor pattern: many authors, a large share of them drive-by.
export const OSS_MIN_AUTHORS = 25;
export const OSS_SINGLE_COMMIT_SHARE = 0.4;

/**
 * Signals that git authors are not employees: `scope: open-source`, a LICENSE plus a public package,
 * or more than 25 authors in 90 days with many single-commit authors.
 */
export function openSourceSignals(input: {
  scope: string | null;
  hasLicense: boolean;
  library: { path: string; reason: string } | null;
  history: HistoryStats;
}): string[] {
  const reasons: string[] = [];
  if (input.scope === "open-source") reasons.push("scope: open-source");
  if (input.hasLicense && input.library)
    reasons.push(`LICENSE + ${input.library.reason} (${input.library.path})`);
  const h = input.history;
  if (
    h.activeAuthors90d > OSS_MIN_AUTHORS &&
    h.singleCommitAuthors90d / h.activeAuthors90d >= OSS_SINGLE_COMMIT_SHARE
  )
    reasons.push(
      `${h.activeAuthors90d} authors in 90 days, ${h.singleCommitAuthors90d} with a single commit`,
    );
  return reasons;
}

/**
 * `--team-size` wins, then the answers file's `teamSize`. Else an open-source repo is not estimated
 * (contributors are not staff). Else authors with at least 3 commits in 90 days, labelled as an estimate.
 */
export function resolveTeamSize(
  history: HistoryStats,
  flag: number | undefined,
  oss: string[],
  declared?: number | null,
): TeamSize {
  if (flag) return { n: flag, source: "flag", openSource: null };
  if (declared) return { n: declared, source: "declared", openSource: null };
  if (oss.length) return { n: 0, source: "none", openSource: { reasons: oss } };
  const n = history.regularAuthors90d;
  return { n, source: n ? "git-estimate" : "none", openSource: null };
}

/**
 * annual_TND = team_size × adoption_share × USD_per_dev_month × 12 × FX.
 * adoption_share = 1.0 (worst case). Repo size is not a multiplier: no source links it to spend.
 */
export function estimateCost(
  history: HistoryStats,
  fx: FxRate,
  team: TeamSize = resolveTeamSize(history, undefined, []),
  bands: PriceBand[] = PRICE_BANDS,
  declaredMonthlyTnd?: number | null,
): CostEstimate {
  const authors = team.n;
  const scenarios = (authors ? bands : []).map((b) => {
    const tnd = b.usdPerDevMonth.map((usd) => round(authors * usd * 12 * fx.tndPerUsd)) as [number, number];
    return {
      ...b,
      tndPerYear: tnd,
      capMultiple: tnd.map((x) => round(x / CARD_CAP_TND, 2)) as [number, number],
    };
  });
  return {
    activeAuthors90d: history.activeAuthors90d,
    teamSize: team.n,
    teamSizeSource: team.source,
    openSource: team.openSource,
    adoptionShareLowerBound: history.activeAuthors90d
      ? round(history.aiAuthors90d / history.activeAuthors90d, 2)
      : null,
    fx,
    cardCapTnd: CARD_CAP_TND,
    cardCapSource: CARD_CAP_SOURCE,
    scenarios,
    declaredSpend: declaredSpend(declaredMonthlyTnd, scenarios),
  };
}

/** Declared monthly spend (answers file) against the card cap and the typical agentic band. */
export function declaredSpend(
  monthlyTnd: number | null | undefined,
  scenarios: CostEstimate["scenarios"],
): CostEstimate["declaredSpend"] {
  if (monthlyTnd === null || monthlyTnd === undefined) return null;
  const tndPerYear = round(monthlyTnd * 12);
  const typical = scenarios.find((s) => s.id === SCORING_BAND);
  const vsTypical = !typical
    ? null
    : tndPerYear < typical.tndPerYear[0]
      ? "below"
      : tndPerYear > typical.tndPerYear[1]
        ? "above"
        : "within";
  return {
    tndPerMonth: monthlyTnd,
    tndPerYear,
    capMultiple: round(tndPerYear / CARD_CAP_TND, 2),
    vsTypical,
  };
}

/** Developers one card cap covers in a band (low..high usage). */
export function devsCovered(band: PriceBand, fx: FxRate): [number, number] {
  const [lo, hi] = band.usdPerDevMonth;
  return [
    round(CARD_CAP_TND / (hi * 12 * fx.tndPerUsd), 1),
    round(CARD_CAP_TND / (lo * 12 * fx.tndPerUsd), 1),
  ];
}
