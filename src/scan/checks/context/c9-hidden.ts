import { hiddenContent } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

export const c9: ScanCheck = {
  id: "C9",
  category: "context",
  risk: "high",
  title: t("Pas de contenu caché ou injecté", "No hidden or injected content"),
  rule: rule("E36"),
  async run(ctx) {
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const issues = files.flatMap((f) =>
      hiddenContent(f.text).map((h) => ({ path: f.path, line: h.line, note: h.kind })),
    );
    if (!issues.length) return scored(10, { summary: t("Rien de caché", "Nothing hidden") });
    return scored(0, {
      evidence: issues.slice(0, 10),
      summary: t(`${issues.length} contenu(s) suspect(s)`, `${issues.length} suspicious item(s)`),
    });
  },
};
