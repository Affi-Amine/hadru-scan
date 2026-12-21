import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";

export const b6: ScanCheck = {
  id: "B6",
  category: "legibility",
  risk: "low",
  title: t("Décisions d'architecture écrites", "Decisions recorded"),
  rule: rule("E7"),
  async run(ctx) {
    const dirs = ["docs/adr", "adr", "docs/decisions", "doc/adr", "docs/architecture"].filter((d) =>
      ctx.files.isDir(d),
    );
    const files = ["ARCHITECTURE.md", "docs/ARCHITECTURE.md", "docs/architecture.md", "DESIGN.md"].filter(
      (f) => ctx.files.exists(f),
    );
    const evidence = [...dirs, ...files].map((path) => ({ path }));
    if (evidence.length)
      return scored(10, {
        evidence,
        summary: t("ADR ou ARCHITECTURE.md présents", "ADRs or ARCHITECTURE.md present"),
      });
    return scored(0, { summary: t("Aucune décision écrite", "No recorded decisions") });
  },
};
