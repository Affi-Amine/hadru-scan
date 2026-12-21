import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] thresholds from practitioners (≤ 5 min / ≤ 10 min), weak evidence:
// docs/research/scan-scorecard.md §2.3 A6 [E21, E22].
const FAST_MIN = 5;
const SLOW_MIN = 10;

export const a6: ScanCheck = {
  id: "A6",
  category: "verification",
  risk: "high",
  title: t("Durée de la suite de tests (--exec)", "Test suite speed (--exec)"),
  requires: ["exec"],
  rule: rule("E22"),
  async run(ctx) {
    if (!ctx.options.exec || !ctx.runner)
      return notApplicable(t("Mesuré seulement avec --exec", "Measured only with --exec"));
    const { test, install } = ctx.manifests.commands;
    if (!test)
      return scored(0, {
        confidence: "measured",
        summary: t("Pas de commande de test à lancer", "No test command to run"),
      });
    const r = await ctx.runner.run(test, {
      cwd: ctx.root,
      timeoutSec: SLOW_MIN * 60 + 60,
      setup: install ? [install] : [],
    });
    const minutes = r.durationMs / 60_000;
    const evidence = [
      { note: test, metric: { name: "duration", value: Math.round(r.durationMs / 1000), unit: "s" } },
      { metric: { name: "exit code", value: r.exitCode ?? -1 } },
    ];
    if (r.timedOut || r.exitCode !== 0)
      return scored(0, {
        confidence: "measured",
        evidence,
        summary: t(`\`${test}\` échoue ou dépasse le délai`, `\`${test}\` fails or times out`),
      });
    const s = minutes <= FAST_MIN ? 10 : minutes <= SLOW_MIN ? 5 : 0;
    const m = { fr: minutes.toFixed(1).replace(".", ","), en: minutes.toFixed(1) };
    return scored(s, {
      confidence: "measured",
      evidence,
      summary: t(`Tests verts en ${m.fr} min`, `Tests green in ${m.en} min`),
    });
  },
};
