import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { costSkipped } from "../util.js";

export const f4: ScanCheck = {
  id: "F4",
  category: "cost",
  risk: "medium",
  title: t("Contrôles de dépense présents", "Spend controls present"),
  rule: rule("E30"),
  async run(ctx) {
    const skip = costSkipped(ctx);
    if (skip) return notApplicable(skip);
    // TODO(M1.1, --machine): also read managed settings / OTel export on the developer's machine.
    if (!ctx.facts.tools.length) return notApplicable(t("Aucun outil IA détecté", "No AI tool detected"));
    const ci = ctx.facts.workflows.map((w) => w.text).join("\n");
    const gateway = ctx.files.all.filter((p) => /(^|\/)(litellm[^/]*\.ya?ml|portkey[^/]*\.json)$/i.test(p));
    const env = JSON.stringify(ctx.facts.claudeSettings?.json.env ?? {});
    const evidence = [];
    if (/--max-budget-usd|max_budget|--max-turns/.test(ci))
      evidence.push({ note: "budget cap in CI agent step" });
    for (const path of gateway) evidence.push({ path, note: "LLM gateway config" });
    if (/ANTHROPIC_BASE_URL|OPENAI_BASE_URL/.test(env))
      evidence.push({ path: ".claude/settings.json", note: "gateway base URL" });
    if (evidence.length)
      return scored(10, {
        evidence,
        summary: t("Plafond ou passerelle présents", "Budget cap or gateway present"),
      });
    if (/CLAUDE_CODE_ENABLE_TELEMETRY|OTEL_/.test(env))
      return scored(5, {
        evidence: [{ path: ".claude/settings.json", note: "telemetry only" }],
        summary: t("Télémétrie seule, pas de plafond", "Telemetry only, no cap"),
      });
    return scored(0, { summary: t("Aucun plafond de dépense visible", "No visible spend cap") });
  },
};
