import { WINDOW_DAYS } from "../../detectors/history.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { countLines, LARGE_FILE_LINES } from "./b1-large-files.js";

// [opinion] docs/research/scan-scorecard.md §2.3 B2: ≤ 3 large hotspots is fine, then scaled down.
const OK_HOTSPOTS = 3;
const CHURN_DAYS = WINDOW_DAYS * 2;

export const b2: ScanCheck = {
  id: "B2",
  category: "legibility",
  risk: "medium",
  title: t("Points chauds (changements × taille)", "Hotspots (churn × size)"),
  rule: rule("E13"),
  async run(ctx) {
    const head = await ctx.git.headDate();
    if (!head) return notApplicable(t("Pas d'historique git", "No git history"));
    if (ctx.git.partialClone)
      return notApplicable(
        t(
          "Clone partiel (blob:none) : l'historique des contenus n'est pas local, rien n'est téléchargé",
          "Partial clone (blob:none): file history is not local and nothing is downloaded",
        ),
      );
    const since = new Date(head.getTime() - CHURN_DAYS * 86_400_000).toISOString();
    const out = await ctx.git.log([`--since=${since}`, "--numstat", "--format=", "--no-renames"]);
    const churn = new Map<string, number>();
    for (const line of out.split("\n")) {
      const [a, d, path] = line.split("\t");
      if (!path) continue;
      churn.set(path, (churn.get(path) ?? 0) + (Number(a) || 0) + (Number(d) || 0));
    }
    const counts = await countLines(ctx);
    const files = [...counts.keys()];
    if (!files.length) return notApplicable(t("Pas de code source détecté", "No source code found"));
    const top = (score: (p: string) => number) => {
      const sorted = [...files].sort((x, y) => score(y) - score(x) || x.localeCompare(y));
      return new Set(sorted.slice(0, Math.max(1, Math.ceil(files.length * 0.1))).filter((p) => score(p) > 0));
    };
    const topChurn = top((p) => churn.get(p) ?? 0);
    const topSize = top((p) => counts.get(p) ?? 0);
    const hot = files
      .filter((p) => topChurn.has(p) && topSize.has(p) && (counts.get(p) ?? 0) > LARGE_FILE_LINES)
      .sort((x, y) => (churn.get(y) ?? 0) - (churn.get(x) ?? 0) || x.localeCompare(y));
    const evidence = hot
      .slice(0, 5)
      .map((path) => ({ path, metric: { name: "churn lines (180 d)", value: churn.get(path) ?? 0 } }));
    const s = hot.length <= OK_HOTSPOTS ? 10 : hot.length <= OK_HOTSPOTS * 2 ? 5 : 0;
    return scored(s, {
      evidence,
      confidence: "inferred",
      summary: t(
        `${hot.length} gros fichiers très modifiés`,
        `${hot.length} large, frequently changed files`,
      ),
    });
  },
};
