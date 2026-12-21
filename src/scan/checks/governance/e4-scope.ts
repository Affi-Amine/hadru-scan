import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";

export const e4: ScanCheck = {
  id: "E4",
  category: "governance",
  risk: "high",
  title: t("Périmètre du dépôt déclaré (.hx/policy.yaml)", "Repo scope declared (.hx/policy.yaml)"),
  rule: rule("E50"),
  async run(ctx) {
    const { policy, policyError } = ctx.facts;
    if (policy)
      return scored(10, {
        evidence: [{ path: ".hx/policy.yaml", note: `scope: ${policy.scope}` }],
        summary: t(`Périmètre : ${policy.scope}`, `Scope: ${policy.scope}`),
      });
    if (policyError)
      return scored(0, {
        evidence: [{ path: ".hx/policy.yaml", note: "invalid" }],
        summary: t(".hx/policy.yaml invalide", "Invalid .hx/policy.yaml"),
      });
    return scored(0, { summary: t("Périmètre non déclaré", "Scope not declared") });
  },
};
