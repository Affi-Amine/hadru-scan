import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";

// Kodus threshold [E4], docs/research/scan-scorecard.md §2.3 B5.
const MIN_CHARS = 500;
export const README = /^readme(\.[a-z]+)?$/i;

export const b5: ScanCheck = {
  id: "B5",
  category: "legibility",
  risk: "medium",
  title: t("README avec installation et commandes", "README with setup and run instructions"),
  rule: rule("E4"),
  async run(ctx) {
    // Case-insensitive: `Readme.md` (express, nest) is as good as `README.md`.
    const path = ctx.files.all.filter((p) => README.test(p)).sort((a, b) => a.length - b.length)[0];
    if (!path) return scored(0, { summary: t("Pas de README", "No README") });
    const text = (await ctx.read(path)) ?? "";
    const c = ctx.manifests.commands;
    const cmds = [c.test, c.build, c.install].filter((x): x is string => !!x);
    const hasBlock = /```|~~~|^ {4}\S/m.test(text);
    const mentions =
      cmds.some((cmd) => text.includes(cmd)) ||
      /(\b(npm|pnpm|yarn|bun|npx|pip|poetry|uv|go|cargo|make|docker|mvn|gradle|dotnet|composer|php artisan|ng)|\.\/(mvnw|gradlew))\s+\w+/.test(
        text,
      );
    const evidence = [{ path, metric: { name: "chars", value: text.length } }];
    if (text.length > MIN_CHARS && hasBlock && mentions)
      return scored(10, { evidence, summary: t("README avec commandes", "README with commands") });
    return scored(5, {
      evidence,
      summary: t("README court ou sans commandes", "README short or without commands"),
    });
  },
};
