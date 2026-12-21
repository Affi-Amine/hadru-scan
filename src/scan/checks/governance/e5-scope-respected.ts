import type { Evidence } from "../../../core/index.js";
import { declaredTools, restrictsAi } from "../../answers.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { aiConfigFiles } from "../util.js";

const CLAUSE = {
  banned: t("IA interdite", "AI banned"),
  "prior-approval": t("accord préalable exigé", "prior approval required"),
  disclosure: t("déclaration exigée", "disclosure required"),
} as const;

export const e5: ScanCheck = {
  id: "E5",
  category: "governance",
  risk: "critical",
  title: t("Périmètre respecté", "Scope respected"),
  rule: rule("E50"),
  async run(ctx) {
    const scope = ctx.facts.policy?.scope;
    const answers = ctx.facts.answers;
    const clause = answers?.clientAiClause;
    const configs = aiConfigFiles(ctx);
    const marked = ctx.facts.history.stats.aiMarkedCommits90d;
    const declared = declaredTools(answers);
    const usageEvidence: Evidence[] = [
      ...configs.slice(0, 10).map((path) => ({ path, note: "AI config" })),
      ...(marked ? [{ metric: { name: "AI-marked commits (90 d)", value: marked } }] : []),
      ...declared.slice(0, 5).map((tool) => ({ note: `declared: ${tool}` })),
    ];
    const used = configs.length > 0 || marked > 0 || declared.length > 0;
    // Detected traces outrank declared ones: the finding is "declared" only when nothing was seen in the repo.
    const confidence = configs.length || marked ? ("detected" as const) : ("declared" as const);

    if (scope === "client-restricted") {
      if (!used) return scored(10, { summary: t("Aucune trace d'IA", "No AI traces") });
      return scored(0, {
        capsGradeAt: "D",
        confidence,
        evidence: usageEvidence.map((e) =>
          e.path ? { ...e, note: "AI config in client-restricted repo" } : e,
        ),
        summary: t(
          "Configuration d'agent IA trouvée dans un dépôt marqué client-restricted",
          "AI agent configuration found in a repository marked client-restricted",
        ),
      });
    }
    // No `.hx/policy.yaml`: a declared client clause stands in for the scope. A repo declared `internal`
    // or `open-source` is not client work, so the clause does not apply to it.
    if (!scope && clause && clause !== "none" && clause !== "unknown") {
      const why = CLAUSE[clause];
      const clauseEvidence = { note: `declared: clientAiClause=${clause}` };
      if (!used)
        return scored(10, {
          confidence: "declared",
          evidence: [clauseEvidence],
          summary: t(
            `Contrat client : ${why.fr} (déclaré) ; aucune trace d'IA`,
            `Client contract: ${why.en} (declared); no AI traces`,
          ),
        });
      if (restrictsAi(clause))
        return scored(0, {
          capsGradeAt: "D",
          confidence: "declared",
          evidence: [clauseEvidence, ...usageEvidence],
          summary: t(
            `Contrat client : ${why.fr} (déclaré), et l'IA est utilisée`,
            `Client contract: ${why.en} (declared), and AI is in use`,
          ),
        });
      return scored(5, {
        confidence: "declared",
        evidence: [clauseEvidence, ...usageEvidence],
        summary: t(
          `Contrat client : ${why.fr} (déclaré) ; vérifier que le client est informé`,
          `Client contract: ${why.en} (declared); check the client has been told`,
        ),
      });
    }
    if (!scope) return notApplicable(t("Périmètre non déclaré", "Scope not declared"));
    if (scope === "internal" && configs.length) {
      const claudeUnsafe = ctx.files.exists("CLAUDE.md") && !ctx.facts.claudeSettings;
      const codexUnsafe =
        ctx.files.exists(".codex/config.toml") &&
        /danger-full-access/.test((await ctx.read(".codex/config.toml")) ?? "");
      if (claudeUnsafe || codexUnsafe)
        return scored(5, { summary: t("Outils IA sans réglages sûrs", "AI tools without safe settings") });
    }
    return scored(10, { summary: t("Conforme au périmètre", "Consistent with scope") });
  },
};
