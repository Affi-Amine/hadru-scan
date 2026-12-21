import { styleStats } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion heuristic] facts ≥ rules, no tree dump > 20 lines: docs/research/scan-scorecard.md §2.3 C5 [E10, E46].
const MAX_TREE = 20;

export const c5: ScanCheck = {
  id: "C5",
  category: "context",
  risk: "low",
  title: t("Des faits plutôt que des règles inventées", "Facts over invented rules"),
  rule: rule("E10"),
  async run(ctx) {
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    let rules = 0;
    let facts = 0;
    const trees = [];
    for (const f of files) {
      const s = styleStats(f.text);
      rules += s.ruleLines;
      facts += s.factLines;
      if (s.longestTree > MAX_TREE)
        trees.push({ path: f.path, metric: { name: "tree lines", value: s.longestTree } });
    }
    const ok = [facts >= rules, trees.length === 0].filter(Boolean).length;
    return scored(ok === 2 ? 10 : ok === 1 ? 5 : 0, {
      confidence: "inferred",
      evidence: [
        { metric: { name: "fact lines", value: facts } },
        { metric: { name: "rule lines", value: rules } },
        ...trees,
      ],
      summary: t(
        `${facts} lignes de faits, ${rules} lignes de règles`,
        `${facts} fact lines, ${rules} rule lines`,
      ),
    });
  },
};
