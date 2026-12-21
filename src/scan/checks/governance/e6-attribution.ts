import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

export const e6: ScanCheck = {
  id: "E6",
  category: "governance",
  risk: "low",
  title: t("Politique d'attribution cohérente", "Attribution policy consistent"),
  rule: rule("E34"),
  async run(ctx) {
    const attribution = ctx.facts.policy?.attribution;
    const h = ctx.facts.history.stats;
    if (!attribution || attribution === "optional")
      return notApplicable(t("Pas de règle d'attribution", "No attribution rule"));
    if (!h.available || !h.commits90d)
      return notApplicable(t("Pas d'historique récent", "No recent history"));
    const evidence = [{ metric: { name: "AI-marked commits (90 d)", value: h.aiMarkedCommits90d } }];
    if (attribution === "required" && h.aiMarkedCommits90d === 0)
      return scored(0, {
        evidence,
        summary: t("Attribution exigée, aucun commit marqué", "Attribution required, no marked commit"),
      });
    if (attribution === "forbidden" && h.aiMarkedCommits90d > 0)
      return scored(0, {
        evidence,
        summary: t(
          "Attribution interdite, commits marqués trouvés",
          "Attribution forbidden, marked commits found",
        ),
      });
    return scored(10, { evidence, summary: t("Cohérent", "Consistent") });
  },
};
