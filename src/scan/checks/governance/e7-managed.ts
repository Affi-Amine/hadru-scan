import { declaredTools, unmanagedTools } from "../../answers.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

export const e7: ScanCheck = {
  id: "E7",
  category: "governance",
  risk: "high",
  title: t("Réglages gérés par l'organisation (--machine)", "Org-managed settings (--machine)"),
  requires: ["machine"],
  rule: rule("E27"),
  async run(ctx) {
    // Personal accounts and free tiers cannot carry org-managed settings (forceLoginOrgUUID blocks them),
    // so a declared personal account fails this check without reading the machine.
    const answers = ctx.facts.answers;
    const unmanaged = unmanagedTools(answers);
    if (unmanaged.length) {
      const names = unmanaged.join(", ");
      return scored(0, {
        confidence: "declared",
        evidence: (answers?.aiTools ?? [])
          .filter((x) => unmanaged.includes(x.tool))
          .map((x) => ({ note: `declared: ${x.tool} (${x.billing})` })),
        summary: t(
          `Usage hors contrôle : ${names} sur comptes personnels ou gratuits (déclaré)`,
          `Unmanaged usage: ${names} on personal accounts or free tiers (declared)`,
        ),
      });
    }
    if (declaredTools(answers).length && (answers?.aiTools ?? []).every((x) => x.billing === "company"))
      return notApplicable(
        t(
          "Sièges société déclarés ; réglages gérés à vérifier avec --machine (pas encore disponible)",
          "Company seats declared; managed settings to check with --machine (not available yet)",
        ),
      );
    // TODO(M1.1, --machine): read the OS managed-settings path (macOS /Library/Application Support/ClaudeCode/),
    // check forceLoginOrgUUID / forceLoginMethod / disableBypassPermissionsMode, print aggregates only.
    return notApplicable(
      t("Nécessite --machine (pas encore disponible)", "Needs --machine (not available yet)"),
    );
  },
};
