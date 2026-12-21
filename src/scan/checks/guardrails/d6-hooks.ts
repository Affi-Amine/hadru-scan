import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";
import { hookText } from "../util.js";

const SECRET_SCANNERS = /\b(gitleaks|betterleaks|detect-secrets|trufflehog|ggshield|secretlint)\b/;

export const d6: ScanCheck = {
  id: "D6",
  category: "guardrails",
  risk: "medium",
  title: t("Des hooks bloquent ce que le texte demande seulement", "Hooks enforce what text only asks"),
  rule: rule("E24"),
  async run(ctx) {
    const evidence = [];
    const hooks = (ctx.facts.claudeSettings?.json.hooks ?? {}) as Record<string, unknown>;
    if (hooks.PreToolUse) evidence.push({ path: ".claude/settings.json", note: "PreToolUse hook" });
    if (ctx.files.exists(".cursor/hooks.json"))
      evidence.push({ path: ".cursor/hooks.json", note: "Cursor hooks" });
    if (SECRET_SCANNERS.test(await hookText(ctx))) evidence.push({ note: "pre-commit secret scan" });
    const ci = ctx.facts.workflows.find((w) => SECRET_SCANNERS.test(w.text));
    if (ci) evidence.push({ path: ci.path, note: "CI secret scan" });
    if (evidence.length)
      return scored(10, { evidence, summary: t("Contrôle bloquant présent", "Blocking control present") });
    return scored(0, { summary: t("Aucun hook ni scan de secrets", "No blocking hook or secret scan") });
  },
};
