import { describe, expect, it } from "vitest";
import type { PortfolioReport, ScanReport } from "../core/index.js";
import { GRADE_FILL, GRADE_ON, HADRU } from "./brand.js";
import { fixLiftsCap, renderScorecard } from "./scorecard.js";
import {
  contrastOnWhite,
  DEFAULT_BRAND,
  gradeFill,
  renderPortfolioHtml,
  renderScorecardHtml,
  resolveBrand,
  safeAccent,
} from "./scorecard-html.js";

const rule = { since: "2026.10", sourceUrl: "https://example.test/rule", sourceDate: "2026-10-28" };

const report: ScanReport = {
  schemaVersion: 1,
  scanId: "20261028-100000-acme",
  generatedAt: "2026-10-28T10:00:00.000Z",
  hxVersion: "0.0.0",
  rulePack: { version: "2026.10", date: "2026-10-28" },
  repo: { name: "acme", headCommit: "abcdef1234567", git: true, scope: "unknown", languages: {} },
  options: { exec: false, machine: false, lang: "fr" },
  overall: { score: 62, uncappedScore: 74, grade: "D", confidence: "detected", capsApplied: [] },
  categories: [
    { category: "verification", weight: 30, score: 82, grade: "B", confidence: "detected" },
    { category: "governance", weight: 15, score: 40, grade: "F", confidence: "detected" },
    { category: "cost", weight: 10, score: null, grade: null, confidence: "detected" },
  ],
  findings: [
    {
      checkId: "A3",
      category: "verification",
      risk: "critical",
      title: { fr: "CI sur chaque PR", en: "CI on every PR" },
      status: "pass",
      score: 10,
      confidence: "detected",
      summary: { fr: "Tests et lint", en: "Tests and lint" },
      evidence: [{ path: ".github/workflows/ci.yml" }],
      rule,
    },
  ],
  inventory: {
    tools: [
      { tool: "copilot", files: [".github/copilot-instructions.md"], ciBots: [], aiMarkedCommits90d: 1 },
    ],
    contextFiles: [],
    mcpServers: [],
    history: {
      available: true,
      windowEnd: "2026-10-28T00:00:00.000Z",
      commits90d: 10,
      aiMarkedCommits90d: 1,
      activeAuthors90d: 4,
      regularAuthors90d: 3,
      singleCommitAuthors90d: 0,
      aiAuthors90d: 1,
    },
    secrets: [
      {
        ruleId: "aws-access-key",
        path: "src/config.ts",
        line: 14,
        commit: null,
        fingerprint: "1a2b3c4d",
        confidence: "high",
      },
    ],
  },
  cost: {
    activeAuthors90d: 4,
    teamSize: 3,
    teamSizeSource: "git-estimate",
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
        tndPerYear: [16152, 26920],
        capMultiple: [1.62, 2.69],
      },
    ],
    declaredSpend: null,
  },
  topFixes: [
    {
      id: "fix-e4",
      checkIds: ["E4"],
      category: "governance",
      title: { fr: "Déclarer le périmètre", en: "Declare the repo scope" },
      action: { fr: "Créer `.hx/policy.yaml`", en: "Create `.hx/policy.yaml`" },
      paths: [".hx/policy.yaml"],
      effortHours: [0.1, 0.25],
      pointsGained: 6,
      removesCap: false,
      measureWithEval: false,
    },
  ],
  answers: null,
};

const declared: ScanReport = {
  ...report,
  overall: { ...report.overall, capsApplied: [{ checkId: "E5", grade: "D" }] },
  findings: [
    ...report.findings,
    {
      checkId: "E5",
      category: "governance",
      risk: "critical",
      title: { fr: "Périmètre respecté", en: "Scope respected" },
      status: "fail",
      score: 0,
      confidence: "declared",
      summary: { fr: "Contrat client : IA interdite (déclaré)", en: "Client contract: AI banned (declared)" },
      evidence: [{ note: "declared: clientAiClause=banned" }],
      capsGradeAt: "D",
      rule,
    },
  ],
  cost: {
    ...report.cost,
    teamSize: 12,
    teamSizeSource: "declared",
    declaredSpend: { tndPerMonth: 1500, tndPerYear: 18000, capMultiple: 1.8, vsTypical: "below" },
  },
  answers: {
    teamSize: 12,
    aiTools: [
      { tool: "ChatGPT", billing: "personal" },
      { tool: "<img src=x onerror=alert(1)>", billing: "company", users: 3 },
    ],
    clientAiClause: "banned",
    usDataTransfer: "no",
    monthlySpendTnd: 1500,
  },
};

describe("scorecard: what the scan can't see", () => {
  it("lists the five questions when no answers were given (FR and EN)", () => {
    const fr = renderScorecard(report, { lang: "fr" });
    expect(fr).toContain("## Ce que le scan ne voit pas");
    expect(fr).toContain("1. Combien de développeurs compte l'équipe ?");
    expect(fr).toContain("5. Dépense IA mensuelle actuelle, si connue (TND) ?");
    expect(fr).toContain("`hadru-scan init-answers`");
    const en = renderScorecard(report, { lang: "en" });
    expect(en).toContain("## What the scan can't see");
    expect(en).toContain("3. Does any client contract restrict or regulate AI use?");
  });

  it("shows declared answers, the declared cap reason, spend vs cap and the US-transfer conflict", () => {
    const fr = renderScorecard(declared, { lang: "fr" });
    expect(fr).not.toContain("## Ce que le scan ne voit pas");
    expect(fr).toContain("## Réponses déclarées");
    expect(fr).toContain("Plafond appliqué : **D** (contrat client restreignant l'IA, déclaré)");
    expect(fr).toContain("Équipe : 12 dev(s) (déclaré)");
    expect(fr).toMatch(/Dépense déclarée : 1\s500 TND\/mois, soit 18\s000 TND\/an = 1,8 × le plafond carte/);
    expect(fr).toContain("⚠ Usage hors contrôle (déclaré) : ChatGPT (compte personnel)");
    expect(fr).toContain("des outils de fournisseurs américains sont présents : copilot");
    expect(fr).toContain("| E5 | Périmètre respecté | échec | 0 | [déclaré] · Contrat client");
    const en = renderScorecard(declared, { lang: "en" });
    expect(en).toContain("Cap applied: **D** (client contract restricting AI, declared)");
    expect(en).toContain("- How many developers are on the team? **12 developer(s)**");
  });
});

describe("scorecard: caps", () => {
  // uncapped 52 is already under D's ceiling (69): the cap changed nothing.
  const idle: ScanReport = {
    ...declared,
    overall: { ...declared.overall, score: 52, uncappedScore: 52, grade: "F" },
  };

  it("keeps the strong cap line only when the cap lowered the grade", () => {
    expect(renderScorecard(declared, { lang: "fr" })).toContain("Plafond appliqué : **D**");
    const fr = renderScorecard(idle, { lang: "fr" });
    expect(fr).not.toContain("Plafond appliqué");
    expect(fr).toContain(
      "_Plafond D (sans effet ici : score déjà inférieur) · contrat client restreignant l'IA, déclaré_",
    );
    expect(renderScorecard(idle, { lang: "en" })).toContain(
      "_Cap D (no effect: score already below) · client contract restricting AI, declared_",
    );
  });

  it("shows an idle cap muted in HTML, without the 'score before cap' aside", () => {
    const strong = renderScorecardHtml(declared, { lang: "en" });
    expect(strong).toContain('<span class="cap">Cap applied: <strong>D</strong>');
    expect(strong).toContain("score before cap: 74");
    const muted = renderScorecardHtml(idle, { lang: "fr" });
    expect(muted).toContain('<span class="cap off">Plafond D (sans effet ici : score déjà inférieur)');
    expect(muted).not.toContain("score avant plafond");
    expect(muted).toContain("· sans effet</span>");
  });
});

describe("scorecard: plain-language summary", () => {
  it("opens with what the grade means, then the weakest category in a full sentence", () => {
    const fr = renderScorecardHtml(report, { lang: "fr" });
    expect(fr).toContain(
      '<p class="sentence">Ce projet n&#39;est pas encore prêt pour les agents IA de code.</p>',
    );
    expect(fr).toContain("Point le plus faible (Usage IA et gouvernance) : </b>Aucune règle écrite");
    expect(fr).toContain("L&#39;agent peut-il vérifier son propre travail ?");
    expect(renderScorecard(report, { lang: "en" })).toContain(
      "| Verification loop | B | 82 | 30 | detected | Can the agent check its own work? |",
    );
  });

  it("marks demo data in the header and the Markdown", () => {
    expect(renderScorecardHtml(report, { lang: "fr", demo: true })).toContain(
      '<span class="demo">démo</span>',
    );
    expect(renderScorecard(report, { lang: "en", demo: true })).toContain(
      "> **Demo data: a fictitious project, no real data.**",
    );
    expect(renderScorecardHtml(report, { lang: "fr" })).not.toContain('class="demo"');
  });

  it("gives each grade its own bar texture so grayscale print tells them apart", () => {
    const fills = (["A", "B", "C", "D", "F"] as const).map(gradeFill);
    expect(new Set(fills).size).toBe(5);
    expect(fills.filter((f) => f.includes("gradient"))).toHaveLength(4);
  });
});

describe("renderScorecardHtml", () => {
  it("is one page whose only remote resource is the Hadru fonts stylesheet (none with --brand none)", () => {
    const html = renderScorecardHtml(report, { lang: "fr" });
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="fr">');
    const withoutFonts = html.replace(
      /<link [^>]*href="https:\/\/fonts\.(googleapis|gstatic)\.com[^"]*"[^>]*>/g,
      "",
    );
    expect(withoutFonts).not.toMatch(/<script|<link|@import|@font-face|url\(|<img|<iframe/i);
    // Offline, the brand fonts fall back to system fonts.
    expect(html).toMatch(/"Atkinson Hyperlegible Next","Segoe UI",Roboto/);
    const neutral = renderScorecardHtml(report, { lang: "fr", brand: { kind: "none" } });
    expect(neutral).not.toMatch(/<script|<link|@import|@font-face|url\(|<img|<iframe|https?:\/\/fonts/i);
    // A4 print, summary then appendix after a page break.
    expect(html).toContain("@page{size:A4");
    expect(html).toContain("break-before:page");
    expect(html.indexOf("Note globale")).toBeLessThan(html.indexOf("Annexe : tous les contrôles"));
  });

  it("has the summary blocks: grade, categories, tools, cost vs cap, governance, fixes, can't-see box, footer", () => {
    const html = renderScorecardHtml(report, { lang: "en" });
    expect(html).toMatch(/<span class="letter">D<\/span>\s*<span class="score">62<small>\/100/);
    expect(html).toContain("Verification loop");
    expect(html).toContain("GitHub Copilot");
    expect(html).toContain("16,152–26,920 TND/year");
    expect(html).toContain("card cap 10,000");
    expect(html).toContain("Client governance");
    expect(html).toContain('<div class="card"><h3><span class="n">1</span>Declare the repo scope</h3>');
    expect(html).toContain("<dd>0.1–0.25 h</dd>");
    expect(html).toContain("<dd>+6 pts</dd>");
    expect(html).toContain("What the scan can&#39;t see");
    expect(html).toContain("Offline, nothing sent.");
    expect(html).toContain("Rules 2026.10 (2026-10-28)");
    expect(html).toContain("Generated by hadru-scan");
    expect(html).toContain("hadru 0.0.0");
  });

  it("never prints secret values: path, line, masked value and fingerprint only", () => {
    const html = renderScorecardHtml(report, { lang: "en" });
    expect(html).toContain("<code>src/config.ts:14</code>");
    expect(html).toContain("<code>****</code>");
  });

  it("marks answer-based content as declared and escapes declared text", () => {
    const html = renderScorecardHtml(declared, { lang: "fr" });
    expect(html).toContain("Réponses déclarées");
    expect(html).not.toContain("Ce que le scan ne voit pas");
    expect(html).toContain('<span class="declared-tag">déclaré</span>');
    expect(html).toContain("dépense déclarée 18");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("brands the header and footer, keeps the accent readable, and rejects CSS injection", () => {
    const html = renderScorecardHtml(report, {
      lang: "fr",
      brand: { name: "Acme <Conseil>", accent: "#0f766e" },
    });
    expect(html).toContain('<div class="brand">Acme &lt;Conseil&gt;</div>');
    expect(html).toContain("Généré par Acme &lt;Conseil&gt;");
    expect(html).toContain("--accent:#0f766e");
    expect(safeAccent("red;}body{display:none")).toBe("#334155");
    expect(safeAccent(undefined)).toBe("#334155");
    const light = safeAccent("#ffee00");
    expect(light).not.toBe("#ffee00");
    expect(contrastOnWhite(light)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("scorecard: tools table", () => {
  // A tool both detected and declared used to get two rows (one from the repo, one from answers.yaml).
  const both: ScanReport = {
    ...declared,
    inventory: {
      ...declared.inventory,
      tools: [{ tool: "claude-code", files: ["CLAUDE.md"], ciBots: [], aiMarkedCommits90d: 5 }],
    },
    answers: {
      ...declared.answers,
      aiTools: [
        { tool: "ChatGPT", billing: "personal" },
        { tool: "Claude Code", billing: "company", users: 4 },
      ],
    },
  };

  it("merges a detected and declared tool into one row, in Markdown", () => {
    const md = renderScorecard(both, { lang: "fr" });
    const rows = md.split("\n").filter((l) => /^\| (claude-code|Claude Code|ChatGPT) \|/.test(l));
    expect(rows).toEqual([
      "| claude-code | `CLAUDE.md` | 5 | [déclaré] siège société, 4 utilisateur(s) |",
      "| ChatGPT | — | — | [déclaré] compte personnel |",
    ]);
    expect(md).toContain("| Outil | Fichiers | Commits IA (90 j) | Paiement |");
  });

  it("merges a detected and declared tool into one row, in HTML", () => {
    const html = renderScorecardHtml(both, { lang: "en" });
    const tbody = html.slice(
      html.indexOf('<table class="tools">'),
      html.indexOf("</table>", html.indexOf('<table class="tools">')),
    );
    expect(tbody.match(/<tr><td>/g)).toHaveLength(2);
    expect(tbody.match(/Claude Code/g)).toHaveLength(1);
    expect(tbody).toContain(
      '<tr><td>Claude Code</td><td><code>CLAUDE.md</code><br><span class="declared-tag">declared</span> company seat, 4 user(s)</td><td class="num">5</td></tr>',
    );
    expect(tbody).toContain(
      '<tr><td>ChatGPT</td><td><span class="declared-tag">declared</span> personal account</td><td class="num">—</td></tr>',
    );
  });

  it("keeps the 3-column Markdown table when nothing is declared", () => {
    const md = renderScorecard(report, { lang: "en" });
    expect(md).toContain("| Tool | Files | AI commits (90 d) |\n");
    expect(md).toContain("| copilot | `.github/copilot-instructions.md` | 1 |");
  });
});

describe("scorecard: cap lifted", () => {
  const fix = {
    ...report.topFixes[0],
    id: "fix-d1",
    checkIds: ["D1"],
    removesCap: true,
  } as ScanReport["topFixes"][number];
  const withCaps = (uncapped: number, caps: { checkId: string; grade: "D" | "F" }[]): ScanReport => ({
    ...report,
    overall: { ...report.overall, score: Math.min(uncapped, 69), uncappedScore: uncapped, capsApplied: caps },
    topFixes: [fix],
  });

  it("says 'cap lifted' only when the cap lowers the score and no other cap holds it", () => {
    expect(fixLiftsCap(withCaps(80, [{ checkId: "D1", grade: "D" }]), fix)).toBe(true);
    // Score already under the ceiling: the header says "no effect", so the fix must not say "lifted".
    const idle = withCaps(42, [{ checkId: "D1", grade: "D" }]);
    expect(fixLiftsCap(idle, fix)).toBe(false);
    expect(renderScorecard(idle, { lang: "fr" })).not.toContain("plafond levé");
    expect(renderScorecardHtml(idle, { lang: "en" })).not.toContain("cap lifted");
    // Another D cap stays: the ceiling does not move.
    const two = withCaps(80, [
      { checkId: "D1", grade: "D" },
      { checkId: "E5", grade: "D" },
    ]);
    expect(fixLiftsCap(two, fix)).toBe(false);
  });
});

describe("renderPortfolioHtml", () => {
  it("renders one table of repos linking to each report", () => {
    const p: PortfolioReport = {
      schemaVersion: 1,
      scanId: "p",
      generatedAt: report.generatedAt,
      root: "work",
      overall: { score: 55, grade: "F" },
      rows: [
        {
          name: "api",
          path: "/w/api",
          score: 71,
          grade: "C",
          caps: [],
          weakestCategory: "guardrails",
          tools: ["claude-code"],
          activeAuthors90d: 5,
          commits90d: 40,
          scope: "internal",
        },
        {
          name: "broken",
          path: "/w/broken",
          score: 0,
          grade: "F",
          caps: [],
          weakestCategory: null,
          tools: [],
          activeAuthors90d: 0,
          commits90d: 0,
          scope: "unknown",
          error: "boom",
        },
      ],
      fx: report.cost.fx,
      activeAuthorsSum: 5,
    };
    const html = renderPortfolioHtml(p, {
      lang: "en",
      link: (r) => (r.error ? null : `repos/${r.name}/scorecard.en.html`),
    });
    expect(html).toContain('<a href="repos/api/scorecard.en.html">api</a>');
    expect(html).toContain("Claude Code");
    expect(html).toContain("Guardrails &amp; security");
    expect(html).toContain("error: boom");
    expect(html).not.toContain('href="repos/broken');
    expect(html).not.toMatch(/<script|url\(/i);
    expect(html).toContain('class="wordmark"');
  });
});

describe("Hadru brand", () => {
  it("is the default: inline wordmark, purple accent token, brand fonts, book grade colours", () => {
    const html = renderScorecardHtml(report, { lang: "en" });
    expect(html).toMatch(/<svg class="wordmark"[^>]*aria-label="Hadru"/);
    expect(html).toContain("M5 0V84M5 56A23 23 0 0 1 51 56V84");
    expect(html).toContain(`--accent:${HADRU.purple}`);
    expect(HADRU.purple).toBe("#9B2C7A");
    expect(html).toContain("fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next");
    // Overall D: the book's D chip, letter and a 2-of-5 meter.
    expect(html).toContain(`background:${GRADE_FILL.D};color:${GRADE_ON.D}`);
    expect(html.match(/<i class="on"><\/i>/g)).toHaveLength(2);
    expect(html).not.toContain('<div class="brand">');
  });

  it("keeps grades sorted by lightness (pale A to dark F) so grayscale print still orders them", () => {
    const lum = (["A", "B", "C", "D", "F"] as const).map((g) => 1 / contrastOnWhite(GRADE_FILL[g]));
    expect([...lum].sort((a, b) => b - a)).toEqual(lum);
  });

  it("--brand none is neutral: no wordmark, no brand name, no tool credit", () => {
    const html = renderScorecardHtml(report, { lang: "en", brand: { kind: "none" } });
    expect(html).not.toContain('class="wordmark"');
    expect(html).not.toContain('class="brand"');
    expect(html).not.toContain("Generated by");
    expect(html).toContain("--accent:#334155");
    expect(resolveBrand(undefined)).toEqual(DEFAULT_BRAND);
    expect(resolveBrand({ name: "Acme" })).toEqual({ kind: "custom", name: "Acme", accent: "#334155" });
  });
});
