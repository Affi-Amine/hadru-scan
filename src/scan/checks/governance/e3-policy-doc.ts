import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";

const AI_HEADING =
  /^#{1,4}.*\b(AI|IA|LLM|Copilot|Claude|Codex|agents?|intelligence artificielle|artificial intelligence)\b/im;

export const e3: ScanCheck = {
  id: "E3",
  category: "governance",
  risk: "medium",
  title: t("Politique IA écrite dans le dépôt", "Written AI policy in repo"),
  rule: rule("E50"),
  async run(ctx) {
    const direct = ctx.files.all.filter(
      (p) => /(^|\/)(AI_POLICY|AI-POLICY|ai-policy|ai_policy)[^/]*$/i.test(p) && !p.includes("node_modules/"),
    );
    if (direct.length)
      return scored(10, {
        evidence: direct.map((path) => ({ path })),
        summary: t("Politique IA présente", "AI policy present"),
      });
    for (const path of [
      "CONTRIBUTING.md",
      "SECURITY.md",
      ".github/CONTRIBUTING.md",
      "docs/CONTRIBUTING.md",
    ]) {
      if (ctx.files.exists(path) && AI_HEADING.test((await ctx.read(path)) ?? ""))
        return scored(10, {
          evidence: [{ path, note: "AI section" }],
          summary: t(`Section IA dans ${path}`, `AI section in ${path}`),
        });
    }
    return scored(0, { summary: t("Aucune politique IA écrite", "No written AI policy") });
  },
};
