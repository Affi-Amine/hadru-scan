import { extractPaths } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] 90 days: docs/research/scan-scorecard.md §2.3 C7 (drift is the main failure class [E14]).
const STALE_DAYS = 90;

export const c7: ScanCheck = {
  id: "C7",
  category: "context",
  risk: "medium",
  title: t("Fichiers de contexte à jour", "Context files are fresh"),
  rule: rule("E14"),
  async run(ctx) {
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const head = await ctx.git.headDate();
    if (!head) return notApplicable(t("Pas d'historique git", "No git history"));
    const stale = [];
    let dated = 0;
    for (const f of files) {
      const last = await ctx.git.lastChangeOf(f.path);
      if (!last) continue;
      dated += 1;
      const age = (head.getTime() - new Date(last).getTime()) / 86_400_000;
      if (age <= STALE_DAYS) continue;
      const refs = [...new Set(extractPaths(f.text).map((r) => r.path.replace(/\/$/, "")))].filter((p) =>
        ctx.files.exists(p),
      );
      if (!refs.length) continue;
      const changed = (
        await ctx.git.log(["-1", "--format=%cI", `--since=${last}`, "--", ...refs.slice(0, 50)])
      ).trim();
      if (changed && new Date(changed).getTime() > new Date(last).getTime())
        stale.push({ path: f.path, metric: { name: "days since edit", value: Math.round(age) } });
    }
    if (!dated) return notApplicable(t("Fichiers pas encore commités", "Files not committed yet"));
    const s = stale.length === 0 ? 10 : stale.length < dated ? 5 : 0;
    return scored(s, {
      evidence: stale,
      summary: stale.length
        ? t(`${stale.length} fichier(s) en retard sur le code`, `${stale.length} file(s) lag behind the code`)
        : t("À jour", "Up to date"),
    });
  },
};
