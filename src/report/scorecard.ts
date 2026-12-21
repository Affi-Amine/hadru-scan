import {
  ANSWER_QUESTIONS,
  type Grade,
  isAnswered,
  type PortfolioReport,
  type ScanCategory,
  type ScanReport,
} from "../core/index.js";
import { fmtNumber, fmtPct, fmtRate } from "./format.js";
import type { Lang } from "./i18n.js";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
const row = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;

export const L = {
  fr: {
    title: "Préparation aux agents IA",
    meta: (repo: string, sha: string, date: string, v: string, rules: string) =>
      `\`${repo}\` @ \`${sha}\` · scanné le ${date} · hadru ${v} · règles ${rules} · hors ligne, rien n'est envoyé`,
    overall: "Note globale",
    confidence: "confiance",
    conf: { measured: "mesurée", detected: "détectée", inferred: "déduite", declared: "déclarée" },
    cap: (g: string, why: string) => `Plafond appliqué : **${g}** (${why})`,
    capNoEffect: (g: string, why: string) => `Plafond ${g} (sans effet ici : score déjà inférieur) · ${why}`,
    capWhy: {
      D1: "secret trouvé",
      D3: "bypassPermissions demandé",
      D4: "Codex sans bac à sable",
      E5: "IA dans un dépôt client-restricted",
    } as Record<string, string>,
    capWhyDeclaredClause: "contrat client restreignant l'IA, déclaré",
    verdict: {
      A: "Ce projet est prêt pour les agents IA de code.",
      B: "Ce projet est presque prêt pour les agents IA de code.",
      C: "Ce projet est en partie prêt pour les agents IA de code.",
      D: "Ce projet n'est pas encore prêt pour les agents IA de code.",
      F: "Ce projet n'est pas prêt pour les agents IA de code.",
    } as Record<Grade, string>,
    weakest: "Point le plus faible",
    sentence: {
      verification: "Rien ne vérifie automatiquement le travail des agents IA avant la relecture humaine.",
      legibility:
        "Le code est difficile à comprendre par petits morceaux : les agents IA y feront des changements larges et risqués.",
      context: "Les agents IA n'ont pas de notice fiable du projet : ils démarrent à l'aveugle.",
      guardrails:
        "Les agents IA travaillent sans garde-fous : les secrets et les commandes dangereuses ne sont pas protégés.",
      governance: "Aucune règle écrite ne dit quand ni comment l'IA peut être utilisée sur ce projet.",
      cost: "La dépense IA n'est ni plafonnée ni suivie.",
      none: "Rien de bloquant : les bases sont en place.",
    } as Record<ScanCategory | "none", string>,
    byCategory: "Par catégorie",
    cols: ["Catégorie", "Note", "Score", "Poids", "Confiance"],
    cats: {
      verification: "Boucle de vérification",
      legibility: "Lisibilité du code",
      context: "Fichiers de contexte",
      guardrails: "Garde-fous et sécurité",
      governance: "Usage IA et gouvernance",
      cost: "Exposition aux coûts",
    } as Record<ScanCategory, string>,
    catHelpCol: "En clair",
    catHelp: {
      verification: "L'agent peut-il vérifier son propre travail ?",
      legibility: "Le code se comprend-il par petits morceaux ?",
      context: "Les agents ont-ils une notice juste du projet ?",
      guardrails: "Secrets et actions risquées sont-ils protégés ?",
      governance: "Des règles écrites encadrent-elles l'IA ?",
      cost: "La dépense IA est-elle estimée et plafonnée ?",
    } as Record<ScanCategory, string>,
    na: "n.d.",
    tools: "Outils IA détectés",
    toolsDeclared: "Outils IA détectés et déclarés",
    toolCols: ["Outil", "Fichiers", "Commits IA (90 j)"],
    toolDeclaredCol: "Paiement",
    noTools: "Aucun outil IA détecté dans les fichiers ou l'historique.",
    aiCommits: (share: string, n: number, total: number) =>
      `Commits avec marqueur IA : ${share} (${n}/${total}, 90 j avant le dernier commit).`,
    noHistory: "Pas d'historique git exploitable.",
    absence: "L'absence de trace ne prouve pas l'absence d'usage (l'attribution peut être désactivée).",
    mcp: (n: number, bad: number) => `MCP : ${n} serveur(s)${bad ? `, ${bad} ⚠` : ""}.`,
    cost: "Coût estimé (TND/an)",
    teamFlag: (n: number) => `Équipe : ${n} dev(s) (--team-size), adoption supposée à 100 % (pire cas).`,
    teamDeclared: (n: number) => `Équipe : ${n} dev(s) (déclaré), adoption supposée à 100 % (pire cas).`,
    spend: (month: string, year: string, mult: string) =>
      `Dépense déclarée : ${month} TND/mois, soit ${year} TND/an = ${mult} × le plafond carte.`,
    vsTypical: {
      below:
        "En dessous de la fourchette agentique typique pour l'équipe : usage partiel ou non payé par la société ?",
      within: "Dans la fourchette agentique typique pour l'équipe.",
      above: "Au-dessus de la fourchette agentique typique pour l'équipe.",
    } as Record<string, string>,
    declaredTag: "déclaré",
    cantSee: "Ce que le scan ne voit pas",
    cantSeeIntro:
      "Un dépôt ne montre ni les comptes IA personnels, ni les abonnements payés, ni les clauses des contrats clients. Répondez à ces questions, puis relancez le scan :",
    cantSeeHow:
      "`hadru scan init-answers` écrit le modèle, puis `hadru scan <dépôt> --answers answers.yaml`.",
    answersTitle: "Réponses déclarées",
    answersNote:
      "Déclarées par l'entreprise, non vérifiées dans le dépôt. Les constats qui en dépendent sont marqués « déclaré ».",
    unanswered: "Sans réponse",
    billing: {
      company: "siège société",
      personal: "compte personnel",
      free: "offre gratuite",
      unknown: "paiement inconnu",
    } as Record<string, string>,
    clause: {
      none: "aucune restriction",
      disclosure: "déclaration de l'IA exigée",
      "prior-approval": "accord préalable du client exigé",
      banned: "IA interdite",
      unknown: "ne sait pas",
    } as Record<string, string>,
    yesNo: { yes: "oui", no: "non", unknown: "ne sait pas" } as Record<string, string>,
    devs: (n: number) => `${n} dev(s)`,
    users: (n: number) => `${n} utilisateur(s)`,
    perMonth: (n: string) => `${n} TND/mois`,
    clauseLine: (v: string) => `Contrats clients (déclaré) : ${v}.`,
    usLine: (v: string) =>
      `Envoi de code ou de données à des fournisseurs IA américains autorisé (déclaré) : ${v}.`,
    usConflict: (tools: string) =>
      `⚠ Envoi vers les États-Unis non autorisé (déclaré), mais des outils de fournisseurs américains sont présents : ${tools}.`,
    unmanagedLine: (tools: string) => `⚠ Usage hors contrôle (déclaré) : ${tools}.`,
    teamEstimate: (n: number, all: number) =>
      `Équipe estimée : ~${n} dev(s) (auteurs avec ≥ 3 commits sur 90 jours, sur ${all} auteur(s)) ; estimation, préciser avec --team-size. Adoption supposée à 100 % (pire cas).`,
    openSource: (why: string, all: number) =>
      `Dépôt open source (${why}) : ses ${all} contributeur(s) ne sont pas des salariés, l'exposition en TND n'est pas estimée et la catégorie est n.d. Passer --team-size N pour l'estimer pour votre équipe.`,
    costCols: ["Scénario", "USD/dev/mois", "TND/an", "× plafond carte"],
    capLine: (cap: string, src: string) =>
      `Plafond carte société (paiements en devises) : ${cap} TND/an (${src}).`,
    covers: (n: string) => `→ le plafond carte couvre environ ${n} dev(s) en usage agentique typique.`,
    fx: (rate: string, date: string, src: string) => `1 USD = ${rate} TND (${src}, ${date}).`,
    noAuthors:
      "Pas d'auteur régulier mesurable (≥ 3 commits sur 90 jours) : coût non estimé. Passer --team-size N.",
    gov: "Gouvernance client",
    scope: "Périmètre",
    scopeUnknown: "non déclaré (créez `.hx/policy.yaml`)",
    violation: "⚠ configuration d'agent IA trouvée dans un dépôt marqué client-restricted",
    iso: "Pistes ISO 27001 pour votre auditeur : A.5.23, A.8.4, A.8.28, A.8.12.",
    secrets: "Secrets probables (valeurs masquées)",
    secretCols: ["Fichier:ligne", "Règle", "Valeur", "Empreinte"],
    history: "historique",
    toReview: "à vérifier",
    reVerify: "à revérifier",
    demo: "Données de démonstration : projet fictif, aucune donnée réelle.",
    reviewNote:
      "Les lignes « à vérifier » (tests, exemples, valeurs de dev) sont listées pour contrôle et ne comptent pas dans la note.",
    assumptions: "Hypothèses",
    assumed: "supposé",
    fixes: "3 actions prioritaires",
    fixCols: ["#", "Action", "Fichier", "Effort", "Gain"],
    capLifted: "plafond levé",
    measure: "puis mesurer : `hadru eval --variants baseline,current`",
    noFixes: "Aucune action prioritaire.",
    method:
      "Méthode : déterministe, hors ligne, aucune donnée envoyée. Pondérations v1 (opinion, non validées). Pas une certification. Sources et dates : `scan.json` → `findings[].rule`.",
    appendix: "Annexe : tous les contrôles",
    appCols: ["Id", "Contrôle", "Statut", "Score", "Détail"],
    status: { pass: "OK", partial: "partiel", fail: "échec", "n/a": "n.d.", error: "erreur" } as Record<
      string,
      string
    >,
    hours: (a: string, b: string) => (a === b ? `${a} h` : `${a}–${b} h`),
    portfolioTitle: "Préparation aux agents IA : portefeuille",
    portfolioMeta: (n: number, date: string) => `${n} dépôt(s) · scanné le ${date} · hors ligne`,
    portfolioOverall: "Note du portefeuille (pondérée par l'activité 90 j)",
    pCols: ["Dépôt", "Note", "Score", "Plafonds", "Point faible", "Outils IA", "Auteurs 90 j", "Périmètre"],
    pAuthors: (n: number) =>
      `Auteurs actifs cumulés : ${n} (une personne sur plusieurs dépôts compte plusieurs fois).`,
  },
  en: {
    title: "AI agent readiness",
    meta: (repo: string, sha: string, date: string, v: string, rules: string) =>
      `\`${repo}\` @ \`${sha}\` · scanned ${date} · hadru ${v} · rules ${rules} · offline, nothing sent`,
    overall: "Overall grade",
    confidence: "confidence",
    conf: { measured: "measured", detected: "detected", inferred: "inferred", declared: "declared" },
    cap: (g: string, why: string) => `Cap applied: **${g}** (${why})`,
    capNoEffect: (g: string, why: string) => `Cap ${g} (no effect: score already below) · ${why}`,
    capWhy: {
      D1: "secret found",
      D3: "bypassPermissions requested",
      D4: "Codex without sandbox",
      E5: "AI in a client-restricted repo",
    } as Record<string, string>,
    capWhyDeclaredClause: "client contract restricting AI, declared",
    verdict: {
      A: "This project is ready for AI coding agents.",
      B: "This project is almost ready for AI coding agents.",
      C: "This project is partly ready for AI coding agents.",
      D: "This project is not yet ready for AI coding agents.",
      F: "This project is not ready for AI coding agents.",
    } as Record<Grade, string>,
    weakest: "Weakest point",
    sentence: {
      verification: "Nothing automatically checks the AI agents' work before a human reviews it.",
      legibility: "The code is hard to understand in small pieces: AI agents will make large, risky changes.",
      context: "AI agents have no reliable guide to the project: they start blind.",
      guardrails: "AI agents work without guardrails: secrets and dangerous commands are not protected.",
      governance: "No written rule says when or how AI may be used on this project.",
      cost: "AI spend is neither capped nor tracked.",
      none: "Nothing blocking: the basics are in place.",
    } as Record<ScanCategory | "none", string>,
    byCategory: "By category",
    cols: ["Category", "Grade", "Score", "Weight", "Confidence"],
    cats: {
      verification: "Verification loop",
      legibility: "Codebase legibility",
      context: "Agent context files",
      guardrails: "Guardrails & security",
      governance: "AI use & governance",
      cost: "Cost exposure",
    } as Record<ScanCategory, string>,
    catHelpCol: "In plain words",
    catHelp: {
      verification: "Can the agent check its own work?",
      legibility: "Can the code be understood in small pieces?",
      context: "Do agents get an accurate project guide?",
      guardrails: "Are secrets and risky actions protected?",
      governance: "Do written rules govern AI use?",
      cost: "Is AI spend estimated and capped?",
    } as Record<ScanCategory, string>,
    na: "n/a",
    tools: "AI tools found",
    toolsDeclared: "AI tools found and declared",
    toolCols: ["Tool", "Files", "AI commits (90 d)"],
    toolDeclaredCol: "Billing",
    noTools: "No AI tool found in files or history.",
    aiCommits: (share: string, n: number, total: number) =>
      `Commits with an AI marker: ${share} (${n}/${total}, 90 days before the last commit).`,
    noHistory: "No usable git history.",
    absence: "Absence of evidence is not evidence of absence (attribution can be turned off).",
    mcp: (n: number, bad: number) => `MCP: ${n} server(s)${bad ? `, ${bad} ⚠` : ""}.`,
    cost: "Estimated cost (TND/year)",
    teamFlag: (n: number) => `Team: ${n} developer(s) (--team-size), adoption assumed 100% (worst case).`,
    teamDeclared: (n: number) => `Team: ${n} developer(s) (declared), adoption assumed 100% (worst case).`,
    spend: (month: string, year: string, mult: string) =>
      `Declared spend: ${month} TND/month, i.e. ${year} TND/year = ${mult} × the card cap.`,
    vsTypical: {
      below:
        "Below the typical agentic range for the team: partial use, or use the company does not pay for?",
      within: "Within the typical agentic range for the team.",
      above: "Above the typical agentic range for the team.",
    } as Record<string, string>,
    declaredTag: "declared",
    cantSee: "What the scan can't see",
    cantSeeIntro:
      "A repo does not show personal AI accounts, paid subscriptions or client contract clauses. Answer these questions, then scan again:",
    cantSeeHow:
      "`hadru scan init-answers` writes the template, then `hadru scan <repo> --answers answers.yaml`.",
    answersTitle: "Declared answers",
    answersNote:
      "Declared by the company, not verified in the repo. Findings that depend on them are marked “declared”.",
    unanswered: "Not answered",
    billing: {
      company: "company seat",
      personal: "personal account",
      free: "free tier",
      unknown: "billing unknown",
    } as Record<string, string>,
    clause: {
      none: "no restriction",
      disclosure: "AI disclosure required",
      "prior-approval": "client's prior approval required",
      banned: "AI banned",
      unknown: "don't know",
    } as Record<string, string>,
    yesNo: { yes: "yes", no: "no", unknown: "don't know" } as Record<string, string>,
    devs: (n: number) => `${n} developer(s)`,
    users: (n: number) => `${n} user(s)`,
    perMonth: (n: string) => `${n} TND/month`,
    clauseLine: (v: string) => `Client contracts (declared): ${v}.`,
    usLine: (v: string) => `Code or data may go to US AI providers (declared): ${v}.`,
    usConflict: (tools: string) =>
      `⚠ Sending to the US is not allowed (declared), but tools from US providers are present: ${tools}.`,
    unmanagedLine: (tools: string) => `⚠ Unmanaged usage (declared): ${tools}.`,
    teamEstimate: (n: number, all: number) =>
      `Estimated team: ~${n} developer(s) (authors with ≥ 3 commits in 90 days, out of ${all}); an estimate, set it with --team-size. Adoption assumed 100% (worst case).`,
    openSource: (why: string, all: number) =>
      `Open-source repo (${why}): its ${all} contributor(s) are not employees, so the TND exposure is not estimated and the category is n/a. Pass --team-size N to estimate it for your team.`,
    costCols: ["Scenario", "USD/dev/month", "TND/year", "× card cap"],
    capLine: (cap: string, src: string) =>
      `Company card cap (foreign-currency payments): ${cap} TND/year (${src}).`,
    covers: (n: string) => `→ the card cap covers about ${n} developer(s) at typical agentic use.`,
    fx: (rate: string, date: string, src: string) => `1 USD = ${rate} TND (${src}, ${date}).`,
    noAuthors:
      "No measurable regular author (≥ 3 commits in 90 days): cost not estimated. Pass --team-size N.",
    gov: "Client governance",
    scope: "Scope",
    scopeUnknown: "not declared (create `.hx/policy.yaml`)",
    violation: "⚠ AI agent configuration found in a repository marked client-restricted",
    iso: "ISO 27001 pointers for your auditor: A.5.23, A.8.4, A.8.28, A.8.12.",
    secrets: "Likely secrets (values masked)",
    secretCols: ["File:line", "Rule", "Value", "Fingerprint"],
    history: "history",
    toReview: "to review",
    reVerify: "to re-verify",
    demo: "Demo data: a fictitious project, no real data.",
    reviewNote:
      "Rows marked “to review” (tests, examples, dev defaults) are listed for a check and do not affect the score.",
    assumptions: "Assumptions",
    assumed: "assumed",
    fixes: "Top 3 fixes",
    fixCols: ["#", "Action", "File", "Effort", "Gain"],
    capLifted: "cap lifted",
    measure: "then measure it: `hadru eval --variants baseline,current`",
    noFixes: "No priority fix.",
    method:
      "Method: deterministic, offline, nothing sent. Weights v1 (opinion, not validated). Not a certification. Sources and dates: `scan.json` → `findings[].rule`.",
    appendix: "Appendix: every check",
    appCols: ["Id", "Check", "Status", "Score", "Detail"],
    status: { pass: "pass", partial: "partial", fail: "fail", "n/a": "n/a", error: "error" } as Record<
      string,
      string
    >,
    hours: (a: string, b: string) => (a === b ? `${a} h` : `${a}–${b} h`),
    portfolioTitle: "AI agent readiness: portfolio",
    portfolioMeta: (n: number, date: string) => `${n} repo(s) · scanned ${date} · offline`,
    portfolioOverall: "Portfolio grade (weighted by 90-day activity)",
    pCols: ["Repo", "Grade", "Score", "Caps", "Weakest", "AI tools", "Authors 90 d", "Scope"],
    pAuthors: (n: number) => `Active authors summed: ${n} (someone on several repos counts several times).`,
  },
} as const;

/** Detected tools sold by US companies. Aider and "other" depend on the model chosen, so they are left out. */
const US_TOOLS = new Set(["claude-code", "codex", "copilot", "cursor", "gemini", "windsurf"]);

/** Declared tool name (free text in answers.yaml) → detector id, so one tool gets one row. */
const TOOL_ALIASES: Record<string, string> = {
  claude: "claude-code",
  claudecode: "claude-code",
  codex: "codex",
  codexcli: "codex",
  openaicodex: "codex",
  copilot: "copilot",
  githubcopilot: "copilot",
  cursor: "cursor",
  gemini: "gemini",
  geminicli: "gemini",
  geminicodeassist: "gemini",
  aider: "aider",
  windsurf: "windsurf",
  codeium: "windsurf",
};

export const toolKey = (name: string) => {
  const k = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return TOOL_ALIASES[k] ?? k;
};

export interface ToolRow {
  /** Detector id (`claude-code`) when detected, else the declared name. */
  tool: string;
  detected: boolean;
  files: string[];
  ciBots: string[];
  /** null for a tool only declared: the history was not searched for it. */
  aiCommits90d: number | null;
  /** Payment and seats from the answers, translated; null when not declared. */
  declared: string | null;
}

/** Detected tools merged with the declared ones: one row per tool, detected first. */
export function toolRows(r: ScanReport, lang: Lang): ToolRow[] {
  const m = L[lang];
  const rows: ToolRow[] = r.inventory.tools.map((t) => ({
    tool: t.tool,
    detected: true,
    files: t.files,
    ciBots: t.ciBots,
    aiCommits90d: t.aiMarkedCommits90d,
    declared: null,
  }));
  for (const d of r.answers?.aiTools ?? []) {
    const info = `${m.billing[d.billing] ?? d.billing}${d.users ? `, ${m.users(d.users)}` : ""}`;
    const hit = rows.find((x) => toolKey(x.tool) === toolKey(d.tool));
    if (hit) hit.declared = hit.declared ? `${hit.declared} ; ${info}` : info;
    else
      rows.push({ tool: d.tool, detected: false, files: [], ciBots: [], aiCommits90d: null, declared: info });
  }
  return rows;
}

export interface AnswerRow {
  question: string;
  /** null when not answered. */
  value: string | null;
}

/** The five questions with the declared value (or null), for the "declared answers" / "can't see" box. */
export function answerRows(r: ScanReport, lang: Lang): AnswerRow[] {
  const m = L[lang];
  const a = r.answers;
  return ANSWER_QUESTIONS.map((q) => {
    if (!a || !isAnswered(a, q.key)) return { question: q.question[lang], value: null };
    let value: string;
    switch (q.key) {
      case "teamSize":
        value = m.devs(a.teamSize as number);
        break;
      case "aiTools":
        value = (a.aiTools ?? [])
          .map((x) => `${x.tool} (${m.billing[x.billing]}${x.users ? `, ${m.users(x.users)}` : ""})`)
          .join(", ");
        break;
      case "clientAiClause":
        value = m.clause[a.clientAiClause as string] ?? String(a.clientAiClause);
        break;
      case "usDataTransfer":
        value = m.yesNo[a.usDataTransfer as string] ?? String(a.usDataTransfer);
        break;
      case "monthlySpendTnd":
        value = m.perMonth(fmtNumber(a.monthlySpendTnd as number, lang));
        break;
    }
    return { question: q.question[lang], value };
  });
}

/** Governance lines built from the answers (unscored except through E5/E7), each marked declared. */
export function declaredGovernance(r: ScanReport, lang: Lang): { text: string; warn: boolean }[] {
  const m = L[lang];
  const a = r.answers;
  if (!a) return [];
  const out: { text: string; warn: boolean }[] = [];
  const unmanaged = (a.aiTools ?? []).filter((x) => x.billing === "personal" || x.billing === "free");
  if (unmanaged.length)
    out.push({
      text: m.unmanagedLine(unmanaged.map((x) => `${x.tool} (${m.billing[x.billing]})`).join(", ")),
      warn: true,
    });
  if (a.clientAiClause)
    out.push({
      text: m.clauseLine(m.clause[a.clientAiClause] ?? a.clientAiClause),
      warn: a.clientAiClause === "banned" || a.clientAiClause === "prior-approval",
    });
  if (a.usDataTransfer) {
    out.push({ text: m.usLine(m.yesNo[a.usDataTransfer] ?? a.usDataTransfer), warn: false });
    const us = r.inventory.tools.filter((x) => US_TOOLS.has(x.tool)).map((x) => x.tool);
    if (a.usDataTransfer === "no" && us.length) out.push({ text: m.usConflict(us.join(", ")), warn: true });
  }
  return out;
}

/** Declared spend line and its position against the typical band; [] without a declared spend. */
export function declaredSpendLines(r: ScanReport, lang: Lang): string[] {
  const d = r.cost.declaredSpend;
  if (!d) return [];
  const m = L[lang];
  const lines: string[] = [
    m.spend(fmtNumber(d.tndPerMonth, lang), fmtNumber(d.tndPerYear, lang), fmtNumber(d.capMultiple, lang, 1)),
  ];
  if (d.vsTypical) lines.push(m.vsTypical[d.vsTypical] as string);
  return lines;
}

/** Why a cap applies; E5 says whether the client restriction was seen in the repo or declared. */
export function capReason(r: ScanReport, checkId: string, lang: Lang): string {
  const m = L[lang];
  const f = r.findings.find((x) => x.checkId === checkId);
  if (checkId === "E5" && f?.confidence === "declared") return m.capWhyDeclaredClause;
  return m.capWhy[checkId] ?? checkId;
}

/** Highest score each grade allows (same bands as packages/scan `GRADE_CEILING`). */
const GRADE_CEILING: Record<Grade, number> = { A: 100, B: 89, C: 79, D: 69, F: 59 };

/** True when the cap lowered the score; false when the score was already at or below the cap. */
export function capHasEffect(r: ScanReport, cap: { grade: Grade }): boolean {
  return r.overall.uncappedScore > GRADE_CEILING[cap.grade];
}

/** First two distinct `path[:line]` of a finding (two notes on one file read as one place). */
export function evidenceRefs(evidence: { path?: string; line?: number }[]): string[] {
  const refs = evidence.filter((e) => e.path).map((e) => `${e.path}${e.line ? `:${e.line}` : ""}`);
  return [...new Set(refs)].slice(0, 2);
}

/**
 * Whether doing this fix raises the grade ceiling: its cap lowers the score now and no other cap that
 * lowers it as much remains. "Cap lifted" next to a cap marked "no effect" would contradict the header.
 */
export function fixLiftsCap(r: ScanReport, fix: { removesCap: boolean; checkIds: string[] }): boolean {
  if (!fix.removesCap) return false;
  const own = r.overall.capsApplied.filter((c) => fix.checkIds.includes(c.checkId));
  const rest = r.overall.capsApplied.filter((c) => !fix.checkIds.includes(c.checkId));
  const ceiling = (cs: { grade: Grade }[]) => Math.min(100, ...cs.map((c) => GRADE_CEILING[c.grade]));
  return own.some((c) => capHasEffect(r, c)) && ceiling(rest) > ceiling(own);
}

/**
 * Cap lines: one strong line per cap that lowered the grade; caps that changed nothing (score already
 * below) share one plain line per grade, so they read as an aside.
 */
export function capLines(r: ScanReport, lang: Lang): { text: string; effective: boolean }[] {
  const m = L[lang];
  const out: { text: string; effective: boolean }[] = [];
  const idle = new Map<Grade, string[]>();
  for (const c of r.overall.capsApplied) {
    const why = capReason(r, c.checkId, lang);
    if (capHasEffect(r, c)) out.push({ text: m.cap(c.grade, why), effective: true });
    else idle.set(c.grade, [...(idle.get(c.grade) ?? []), why]);
  }
  for (const [grade, whys] of idle)
    out.push({
      text: m.capNoEffect(grade, [...new Set(whys)].join(lang === "fr" ? " ; " : "; ")),
      effective: false,
    });
  return out;
}

/** Headline: what the grade means, then the weakest category in a sentence that stands on its own. */
export function headline(
  r: ScanReport,
  lang: Lang,
): { verdict: string; weakest: { name: string; sentence: string } | null } {
  const m = L[lang];
  const w = weakestCategory(r);
  return {
    verdict: m.verdict[r.overall.grade],
    weakest: w ? { name: m.cats[w], sentence: m.sentence[w] } : null,
  };
}

const SCANNER_LINE: Record<Lang, Record<string, string>> = {
  fr: {
    used: "Analyse : règles intégrées + gitleaks (valeurs masquées).",
    absent: "gitleaks non installé : règles intégrées seulement.",
    skipped: "gitleaks désactivé (--no-gitleaks) : règles intégrées seulement.",
    failed: "gitleaks en échec : règles intégrées seulement.",
  },
  en: {
    used: "Scanned with built-in rules + gitleaks (values masked).",
    absent: "gitleaks not installed: built-in rules only.",
    skipped: "gitleaks skipped (--no-gitleaks): built-in rules only.",
    failed: "gitleaks failed: built-in rules only.",
  },
};

/** Which secret scanners ran (D1 evidence `gitleaks: <status>`); null for reports from older versions. */
export function secretScannerLine(r: ScanReport, lang: Lang): string | null {
  const note = r.findings
    .find((f) => f.checkId === "D1")
    ?.evidence.find((e) => e.note?.startsWith("gitleaks: "))?.note;
  return note ? (SCANNER_LINE[lang][note.slice(10)] ?? null) : null;
}

/** Why a secret match is only "to review"; scan.json keeps the English reason, the report translates it. */
const SECRET_REASON_FR: Record<string, string> = {
  "default of an env placeholder": "valeur par défaut d'une variable d'environnement",
  "test path": "fichier de test",
  "dev/sample profile": "profil de dev ou d'exemple",
  "dev default or placeholder": "valeur de dev ou factice",
  "GUID (often an identifier)": "GUID (souvent un identifiant)",
  "base64 of readable text (sample)": "base64 d'un texte lisible (exemple)",
  "low entropy": "valeur peu aléatoire",
  "example value": "valeur d'exemple",
  "example file": "fichier d'exemple",
  "low confidence": "confiance faible",
};

export function secretReason(reason: string | undefined, lang: Lang): string {
  if (!reason) return "?";
  return lang === "fr" ? (SECRET_REASON_FR[reason] ?? reason) : reason;
}

/** Card-cap source: scan.json says "…, to re-verify" in English. */
export function capSource(src: string, lang: Lang): string {
  return src.replace(/,?\s*to re-verify$/, `, ${L[lang].reVerify}`);
}

/** Open-source signals, stored in English in scan.json. */
export function ossReasonText(reason: string, lang: Lang): string {
  if (lang === "en") return reason;
  const lib = /^LICENSE \+ (npm|python) package \((.+)\)$/.exec(reason);
  if (lib) return `LICENSE + paquet ${lib[1] === "npm" ? "npm" : "Python"} (${lib[2]})`;
  const a = /^(\d+) authors in 90 days, (\d+) with a single commit$/.exec(reason);
  if (a) return `${a[1]} auteurs en 90 j, dont ${a[2]} avec un seul commit`;
  return reason;
}

/** Category the one-line verdict talks about: the lowest one under 80, heavier weight first on ties. */
export function weakestCategory(r: ScanReport): ScanCategory | null {
  return (
    r.categories
      .filter((c) => c.score !== null && (c.score as number) < 80)
      .sort((a, b) => (a.score as number) - (b.score as number) || b.weight - a.weight)[0]?.category ?? null
  );
}

const range = (lo: number, hi: number, lang: Lang, digits = 0) =>
  lo === hi ? fmtNumber(lo, lang, digits) : `${fmtNumber(lo, lang, digits)}–${fmtNumber(hi, lang, digits)}`;

/** One-page scorecard (docs/research/scan-scorecard.md §3), plus an appendix of every check. */
export function renderScorecard(r: ScanReport, opts: { lang: Lang; demo?: boolean }): string {
  const { lang } = opts;
  const m = L[lang];
  const sep = lang === "fr" ? " : " : ": ";
  const out: string[] = [];
  const sha = r.repo.headCommit === "none" ? "none" : r.repo.headCommit.slice(0, 7);
  out.push(`# ${m.title}${sep}${r.repo.name}`, "");
  out.push(m.meta(r.repo.name, sha, r.generatedAt.slice(0, 10), r.hxVersion, r.rulePack.version), "");
  if (opts.demo) out.push(`> **${m.demo}**`, "");

  // 1. Overall
  out.push(`## ${m.overall}${sep}${r.overall.grade} · ${fmtNumber(r.overall.score, lang)}/100`, "");
  out.push(`${m.confidence}${sep}${m.conf[r.overall.confidence]}`);
  for (const c of capLines(r, lang)) out.push("", c.effective ? c.text : `_${c.text}_`);
  const head = headline(r, lang);
  out.push(
    "",
    `> **${head.verdict}** ${head.weakest ? `${m.weakest} (${head.weakest.name})${sep}${head.weakest.sentence}` : m.sentence.none}`,
    "",
  );

  // 2. By category
  const catCols = [...m.cols, m.catHelpCol];
  out.push(`## ${m.byCategory}`, "", row(catCols), row(catCols.map(() => "---")));
  for (const c of r.categories)
    out.push(
      row([
        m.cats[c.category],
        c.grade ?? m.na,
        c.score === null ? m.na : fmtNumber(c.score, lang),
        String(c.weight),
        m.conf[c.confidence],
        m.catHelp[c.category],
      ]),
    );
  out.push("");
  // Checks that pass on something we cannot see offline (PR builds on Jenkins/Azure/CircleCI, exact
  // Maven/NuGet versions as a lock) say so, so a reader can verify it.
  const assumed = r.findings.flatMap((f) => (f.assumptions ?? []).map((a) => `${f.checkId} ${a[lang]}`));
  if (assumed.length) out.push(`${m.assumptions}${sep}${assumed.join(" ; ")}.`, "");

  // 3. Tools
  const tools = toolRows(r, lang);
  out.push(`## ${tools.some((t) => t.declared) ? m.toolsDeclared : m.tools}`, "");
  if (tools.length) {
    const declared = tools.some((t) => t.declared);
    const cols = declared ? [...m.toolCols, m.toolDeclaredCol] : [...m.toolCols];
    out.push(row(cols), row(cols.map(() => "---")));
    for (const t of tools) {
      const files =
        [...t.files.slice(0, 4), ...t.ciBots.slice(0, 2)].map((f) => `\`${f}\``).join(", ") +
        (t.files.length > 4 ? " …" : "");
      const cells = [t.tool, files || "—", t.aiCommits90d === null ? "—" : String(t.aiCommits90d)];
      if (declared) cells.push(t.declared ? `[${m.declaredTag}] ${t.declared}` : "—");
      out.push(row(cells));
    }
  } else out.push(m.noTools);
  const h = r.inventory.history;
  out.push(
    "",
    h.available && h.commits90d
      ? m.aiCommits(fmtPct(h.aiMarkedCommits90d / h.commits90d, lang), h.aiMarkedCommits90d, h.commits90d)
      : m.noHistory,
  );
  if (r.inventory.mcpServers.length) {
    const bad = r.inventory.mcpServers.filter(
      (s) => !s.pinned || s.literalSecretsInEnv || s.transport !== "stdio",
    ).length;
    out.push(m.mcp(r.inventory.mcpServers.length, bad));
  }
  out.push(m.absence, "");

  // 4. Cost
  out.push(`## ${m.cost}`, "");
  const c = r.cost;
  if (c.openSource)
    out.push(
      m.openSource(c.openSource.reasons.map((x) => ossReasonText(x, lang)).join("; "), c.activeAuthors90d),
    );
  else if (c.teamSize && c.scenarios.length) {
    const who =
      c.teamSizeSource === "flag"
        ? m.teamFlag(c.teamSize)
        : c.teamSizeSource === "declared"
          ? m.teamDeclared(c.teamSize)
          : m.teamEstimate(c.teamSize, c.activeAuthors90d);
    out.push(who, "", row([...m.costCols]), row(m.costCols.map(() => "---")));
    for (const s of c.scenarios)
      out.push(
        row([
          s.label[lang],
          range(s.usdPerDevMonth[0], s.usdPerDevMonth[1], lang),
          range(s.tndPerYear[0], s.tndPerYear[1], lang),
          range(s.capMultiple[0], s.capMultiple[1], lang, 1),
        ]),
      );
    out.push("");
    const typical = c.scenarios.find((s) => s.id === "agentic-typical");
    if (typical) {
      const per = (usd: number) => c.cardCapTnd / (usd * 12 * c.fx.tndPerUsd);
      out.push(m.covers(range(per(typical.usdPerDevMonth[1]), per(typical.usdPerDevMonth[0]), lang, 1)));
    }
  } else out.push(m.noAuthors);
  const spend = declaredSpendLines(r, lang);
  if (spend.length) out.push("", spend.join(" "));
  out.push(
    "",
    m.capLine(fmtNumber(c.cardCapTnd, lang), capSource(c.cardCapSource, lang)),
    m.fx(fmtRate(c.fx.tndPerUsd, lang), c.fx.date, c.fx.source),
    "",
  );

  // 5. Governance
  out.push(`## ${m.gov}`, "");
  out.push(`${m.scope}${sep}${r.repo.scope === "unknown" ? m.scopeUnknown : `\`${r.repo.scope}\``}`);
  if (r.findings.some((f) => f.checkId === "E5" && f.status === "fail" && f.confidence !== "declared"))
    out.push("", m.violation);
  for (const g of declaredGovernance(r, lang)) out.push("", g.text);
  out.push("", m.iso, "");

  // What the scan can't see: the questionnaire, or the declared answers.
  const answers = answerRows(r, lang);
  const missing = answers.filter((a) => a.value === null);
  if (missing.length < answers.length) {
    out.push(`## ${m.answersTitle}`, "", `_${m.answersNote}_`, "");
    for (const a of answers) out.push(`- ${a.question} **${a.value ?? `${m.unanswered}`}**`);
    out.push("");
  } else {
    out.push(`## ${m.cantSee}`, "", m.cantSeeIntro, "");
    answers.forEach((a, i) => {
      out.push(`${i + 1}. ${a.question}`);
    });
    out.push("", m.cantSeeHow, "");
  }

  // Secrets: file and line only, value always masked.
  if (r.inventory.secrets.length) {
    out.push(`## ${m.secrets}`, "", row([...m.secretCols]), row(m.secretCols.map(() => "---")));
    for (const s of r.inventory.secrets.slice(0, 10))
      out.push(
        row([
          `\`${s.path}:${s.line}\`${s.commit ? ` (${m.history} ${s.commit})` : ""}`,
          s.confidence === "high"
            ? s.ruleId
            : `${s.ruleId} (${m.toReview}${sep}${secretReason(s.reason, lang)})`,
          "`****`",
          `\`${s.fingerprint}\``,
        ]),
      );
    if (r.inventory.secrets.length > 10) out.push(row([`+${r.inventory.secrets.length - 10}`, "", "", ""]));
    out.push("");
    if (r.inventory.secrets.some((s) => s.confidence !== "high")) out.push(m.reviewNote, "");
    const scanner = secretScannerLine(r, lang);
    if (scanner) out.push(scanner, "");
  }

  // 6. Fixes
  out.push(`## ${m.fixes}`, "");
  if (r.topFixes.length) {
    out.push(row([...m.fixCols]), row(m.fixCols.map(() => "---")));
    r.topFixes.forEach((f, i) => {
      const gain = `${f.pointsGained > 0 ? `+${fmtNumber(f.pointsGained, lang, 1).replace(/[,.]0$/, "")}` : "0"}${fixLiftsCap(r, f) ? ` (${m.capLifted})` : ""}`;
      const action = `**${f.title[lang]}.** ${f.action[lang]}${f.measureWithEval ? `, ${m.measure}` : ""}`;
      out.push(
        row([
          String(i + 1),
          action,
          f.paths.map((p) => `\`${p}\``).join(", ") || "—",
          m.hours(
            fmtNumber(f.effortHours[0], lang, 2).replace(/[,.]?0+$/, ""),
            fmtNumber(f.effortHours[1], lang, 2).replace(/[,.]?0+$/, ""),
          ),
          gain,
        ]),
      );
    });
  } else out.push(m.noFixes);
  out.push("", "---", "", `_${m.method}_`, "");

  // Appendix
  out.push(`## ${m.appendix}`, "", row([...m.appCols]), row(m.appCols.map(() => "---")));
  for (const f of r.findings) {
    const where = evidenceRefs(f.evidence)
      .map((ref) => `\`${ref}\``)
      .join(", ");
    out.push(
      row([
        f.checkId,
        f.title[lang],
        m.status[f.status] ?? f.status,
        f.score === null ? m.na : fmtNumber(f.score, lang, 1).replace(/[,.]0$/, ""),
        [
          f.confidence === "declared" ? `[${m.declaredTag}]` : "",
          f.summary?.[lang],
          ...(f.assumptions ?? []).map((a) => `${m.assumed}${sep}${a[lang]}`),
          where,
        ]
          .filter(Boolean)
          .join(" · "),
      ]),
    );
  }
  out.push("");
  return out.join("\n");
}

export function renderPortfolio(p: PortfolioReport, opts: { lang: Lang }): string {
  const { lang } = opts;
  const m = L[lang];
  const sep = lang === "fr" ? " : " : ": ";
  const out = [`# ${m.portfolioTitle}`, "", m.portfolioMeta(p.rows.length, p.generatedAt.slice(0, 10)), ""];
  if (p.overall)
    out.push(
      `## ${m.portfolioOverall}${sep}${p.overall.grade} · ${fmtNumber(p.overall.score, lang)}/100`,
      "",
    );
  out.push(row([...m.pCols]), row(m.pCols.map(() => "---")));
  for (const r of [...p.rows].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name))) {
    if (r.error) {
      out.push(row([r.name, "—", "—", "", `error: ${r.error}`, "", "", ""]));
      continue;
    }
    out.push(
      row([
        r.name,
        r.grade,
        fmtNumber(r.score, lang),
        r.caps.join(", "),
        r.weakestCategory ? m.cats[r.weakestCategory] : "—",
        r.tools.join(", ") || "—",
        String(r.activeAuthors90d),
        r.scope,
      ]),
    );
  }
  out.push(
    "",
    m.pAuthors(p.activeAuthorsSum),
    m.fx(fmtRate(p.fx.tndPerUsd, lang), p.fx.date, p.fx.source),
    "",
    `_${m.method}_`,
    "",
  );
  return out.join("\n");
}
