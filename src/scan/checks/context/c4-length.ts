import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { num } from "../util.js";

// Vendor guidance: Claude Code "under 200 lines" [E24], OpenAI ~100 lines [E26].
// [opinion] bands 150 / 300: docs/research/scan-scorecard.md §2.3 C4.
const GOOD = 150;
const OK = 300;

export const c4: ScanCheck = {
  id: "C4",
  category: "context",
  risk: "medium",
  title: t("Longueur conforme aux recommandations", "Length within vendor guidance"),
  rule: rule("E24"),
  async run(ctx) {
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const longest = [...files].sort((a, b) => b.lines - a.lines || a.path.localeCompare(b.path))[0];
    if (!longest) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const evidence = files
      .filter((f) => f.lines > GOOD)
      .map((f) => ({ path: f.path, metric: { name: "lines", value: f.lines } }));
    const s = longest.lines <= GOOD ? 10 : longest.lines <= OK ? 5 : 0;
    return scored(s, {
      evidence,
      summary: t(
        `Le plus long : ${longest.path}, ${num(longest.lines, 0).fr} lignes`,
        `Longest: ${longest.path}, ${num(longest.lines, 0).en} lines`,
      ),
    });
  },
};
