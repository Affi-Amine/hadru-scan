import { describe, expect, it } from "vitest";
import type { ScanReport } from "../core/index.js";
import { renderPortfolio, renderScorecard } from "./scorecard.js";

const report: ScanReport = {
  schemaVersion: 1,
  scanId: "20261028-100000-acme",
  generatedAt: "2026-10-28T10:00:00.000Z",
  hxVersion: "0.0.0",
  rulePack: { version: "2026.10", date: "2026-10-28" },
  repo: {
    name: "acme",
    headCommit: "abcdef1234567",
    git: true,
    scope: "internal",
    languages: { TypeScript: 3 },
  },
  options: { exec: false, machine: false, lang: "fr" },
  overall: { score: 71, uncappedScore: 71, grade: "C", confidence: "detected", capsApplied: [] },
  categories: [
    { category: "verification", weight: 30, score: 82, grade: "B", confidence: "detected" },
    { category: "guardrails", weight: 20, score: 48, grade: "F", confidence: "detected" },
    { category: "cost", weight: 10, score: null, grade: null, confidence: "detected" },
  ],
  findings: [],
  inventory: {
    tools: [{ tool: "claude-code", files: ["CLAUDE.md"], ciBots: [], aiMarkedCommits90d: 2 }],
    contextFiles: [],
    mcpServers: [],
    history: {
      available: true,
      windowEnd: "2026-10-28T00:00:00.000Z",
      commits90d: 10,
      aiMarkedCommits90d: 2,
      activeAuthors90d: 12,
      regularAuthors90d: 9,
      singleCommitAuthors90d: 1,
      aiAuthors90d: 3,
    },
    secrets: [],
  },
  cost: {
    activeAuthors90d: 12,
    teamSize: 12,
    teamSizeSource: "flag",
    openSource: null,
    adoptionShareLowerBound: 0.25,
    fx: { tndPerUsd: 2.9911, date: "2026-10-22", source: "BCT" },
    cardCapTnd: 10000,
    cardCapSource: "BCT Circ. 2016-09",
    scenarios: [
      {
        id: "agentic-typical",
        label: { fr: "Agentique, typique", en: "Agentic, typical" },
        usdPerDevMonth: [150, 250],
        sourceUrl: "https://code.claude.com/docs/en/costs",
        sourceDate: "2026-10-28",
        tndPerYear: [64608, 107680],
        capMultiple: [6.46, 10.77],
      },
    ],
    declaredSpend: null,
  },
  topFixes: [
    {
      id: "fix-a3",
      checkIds: ["A3"],
      category: "verification",
      title: { fr: "Faire tourner tests + lint en CI", en: "Run tests + lint in CI" },
      action: { fr: "Créer un workflow", en: "Add a workflow" },
      paths: [".github/workflows/ci.yml"],
      effortHours: [1, 2],
      pointsGained: 9,
      removesCap: false,
      measureWithEval: false,
    },
  ],
  answers: null,
};

describe("renderScorecard", () => {
  it("renders the FR one-pager: grade, sentence from the weakest category, cost vs cap, fixes", () => {
    const md = renderScorecard(report, { lang: "fr" });
    expect(md).toContain("## Note globale : C · 71/100");
    expect(md).toContain(
      "> **Ce projet est en partie prêt pour les agents IA de code.** Point le plus faible (Garde-fous et sécurité) : Les agents IA travaillent sans garde-fous",
    );
    expect(md).toContain("| Garde-fous et sécurité | F | 48 | 20 | détectée |");
    expect(md).toContain("| Exposition aux coûts | n.d. | n.d. | 10 | détectée |");
    expect(md).toMatch(/Commits avec marqueur IA : 20\s%/);
    expect(md).toMatch(/\| Agentique, typique \| 150–250 \| 64\s608–107\s680 \| 6,5–10,8 \|/);
    expect(md).toContain("1 USD = 2,9911 TND (BCT, 2026-10-22)");
    expect(md).toContain(
      "| 1 | **Faire tourner tests + lint en CI.** Créer un workflow | `.github/workflows/ci.yml` | 1–2 h | +9 |",
    );
  });

  it("labels a git estimate, and skips the TND exposure for an open-source repo", () => {
    const est = { ...report, cost: { ...report.cost, teamSize: 9, teamSizeSource: "git-estimate" as const } };
    expect(renderScorecard(est, { lang: "en" })).toContain("Estimated team: ~9 developer(s)");
    const oss = {
      ...report,
      cost: { ...report.cost, teamSize: 0, teamSizeSource: "none" as const, scenarios: [] },
    };
    oss.cost.openSource = { reasons: ["LICENSE + npm package (package.json)"] };
    const md = renderScorecard(oss, { lang: "fr" });
    expect(md).toContain("Dépôt open source (LICENSE + paquet npm (package.json))");
    expect(renderScorecard(oss, { lang: "en" })).toContain(
      "Open-source repo (LICENSE + npm package (package.json))",
    );
    expect(md).not.toContain("| Agentique, typique |");
  });

  it("renders EN and a portfolio table", () => {
    expect(renderScorecard(report, { lang: "en" })).toContain("## Overall grade: C · 71/100");
    const p = renderPortfolio(
      {
        schemaVersion: 1,
        scanId: "p",
        generatedAt: report.generatedAt,
        root: "work",
        overall: { score: 71, grade: "C" },
        rows: [
          {
            name: "acme",
            path: "/w/acme",
            score: 71,
            grade: "C",
            caps: [],
            weakestCategory: "guardrails",
            tools: ["claude-code"],
            activeAuthors90d: 12,
            commits90d: 10,
            scope: "internal",
          },
        ],
        fx: report.cost.fx,
        activeAuthorsSum: 12,
      },
      { lang: "en" },
    );
    expect(p).toContain("| acme | C | 71 |  | Guardrails & security | claude-code | 12 | internal |");
  });

  it("lists assumptions in the scorecard and the appendix, and notes that review secrets are not scored", () => {
    const rule = { since: "2026.10", sourceUrl: "https://example.test/", sourceDate: "2026-10-28" };
    const withAssumptions: ScanReport = {
      ...report,
      findings: [
        {
          checkId: "A3",
          category: "verification",
          risk: "critical",
          title: { fr: "CI", en: "CI" },
          status: "pass",
          score: 10,
          confidence: "detected",
          summary: { fr: "Tests et lint sur chaque PR", en: "Tests and lint on every PR" },
          evidence: [{ path: "Jenkinsfile", note: "runs on PR (assumed)" }],
          assumptions: [
            {
              fr: "Jenkins supposé construire les PR (pipeline multibranch, réglage serveur)",
              en: "Jenkins assumed to build PRs (multibranch pipeline, a server setting)",
            },
          ],
          rule,
        },
      ],
      inventory: {
        ...report.inventory,
        secrets: [
          {
            ruleId: "config-credential",
            path: "src/main/resources/application-dev.yml",
            line: 3,
            commit: null,
            fingerprint: "abcd1234",
            confidence: "review",
            reason: "dev/sample profile",
          },
        ],
      },
    };
    const fr = renderScorecard(withAssumptions, { lang: "fr" });
    expect(fr).toContain("Hypothèses : A3 Jenkins supposé construire les PR");
    expect(fr).toContain("supposé : Jenkins supposé construire les PR");
    expect(fr).toContain("ne comptent pas dans la note");
    const en = renderScorecard(withAssumptions, { lang: "en" });
    expect(en).toContain("Assumptions: A3 Jenkins assumed to build PRs");
    expect(en).toContain("Tests and lint on every PR · assumed: Jenkins assumed");
    expect(en).toContain("config-credential (to review: dev/sample profile)");
    expect(en).toContain("do not affect the score");
    expect(renderScorecard(report, { lang: "en" })).not.toContain("Assumptions:");
  });
});
