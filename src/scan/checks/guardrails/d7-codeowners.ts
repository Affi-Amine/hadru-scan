import { globToRegExp, patternLines } from "../../glob.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { aiConfigFiles } from "../util.js";

export const d7: ScanCheck = {
  id: "D7",
  category: "guardrails",
  risk: "medium",
  title: t("Les fichiers de config IA ont un propriétaire", "AI agent config files are owned"),
  rule: rule("E3"),
  async run(ctx) {
    const targets = aiConfigFiles(ctx);
    if (!targets.length) return notApplicable(t("Aucune config IA", "No AI config"));
    const path = ["CODEOWNERS", ".github/CODEOWNERS", "docs/CODEOWNERS", ".gitlab/CODEOWNERS"].find((p) =>
      ctx.files.exists(p),
    );
    if (!path) return scored(0, { summary: t("Pas de CODEOWNERS", "No CODEOWNERS") });
    const patterns = patternLines((await ctx.read(path)) ?? "")
      .map((l) => l.split(/\s+/))
      .filter((parts) => parts.length >= 2)
      .map((parts) => globToRegExp(parts[0] as string));
    const unowned = targets.filter((f) => !patterns.some((re) => re.test(f)));
    const evidence = unowned.slice(0, 10).map((p) => ({ path: p, note: "no owner" }));
    const s = unowned.length === 0 ? 10 : unowned.length < targets.length ? 5 : 0;
    return scored(s, {
      evidence,
      summary: t(
        `${targets.length - unowned.length}/${targets.length} fichiers couverts`,
        `${targets.length - unowned.length}/${targets.length} files owned`,
      ),
    });
  },
};
