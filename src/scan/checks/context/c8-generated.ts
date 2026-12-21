import { aiToolsInCommit } from "../../detectors/history.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

export const c8: ScanCheck = {
  id: "C8",
  category: "context",
  risk: "low",
  title: t("Pas un fichier généré par IA jamais relu", "Not an unedited AI-generated file"),
  rule: rule("E10"),
  async run(ctx) {
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    if (!ctx.git.hasCommits) return notApplicable(t("Pas d'historique git", "No git history"));
    const unedited = [];
    for (const f of files) {
      const first = await ctx.git.firstCommitOf(f.path);
      if (!first || !aiToolsInCommit(first.body).length) continue;
      const later = await ctx.git.log(["--format=%H%x00%B%x1e", `${first.sha}..HEAD`, "--", f.path]);
      const humanEdit = later
        .split("\x1e")
        .filter((r) => r.trim())
        .some((r) => !aiToolsInCommit(r).length);
      if (!humanEdit)
        unedited.push({ path: f.path, note: `created in ${first.sha.slice(0, 7)} with an AI trailer` });
    }
    if (!unedited.length)
      return scored(10, { summary: t("Aucun fichier IA non relu", "No unedited AI-generated file") });
    return scored(5, {
      confidence: "inferred",
      evidence: unedited,
      summary: t(
        `${unedited.length} fichier(s) générés par IA, jamais retouchés`,
        `${unedited.length} AI-generated file(s), never edited by a human`,
      ),
    });
  },
};
