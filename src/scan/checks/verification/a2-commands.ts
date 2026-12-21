import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";

const INTERPRETED = new Set(["JavaScript", "Python", "Ruby", "PHP", "SQL"]);

export const a2: ScanCheck = {
  id: "A2",
  category: "verification",
  risk: "high",
  title: t("Une commande pour tester, construire, linter", "One command each for test, build, lint"),
  rule: rule("E3"),
  async run(ctx) {
    const c = ctx.manifests.commands;
    // Plain JavaScript, Python, Ruby or PHP has nothing to compile: no build command is needed.
    const langs = Object.keys(ctx.facts.languages);
    const needsBuild = !!c.build || !langs.length || langs.some((l) => !INTERPRETED.has(l));
    const roles = needsBuild ? (["test", "build", "lint"] as const) : (["test", "lint"] as const);
    const evidence = roles.filter((k) => c[k]).map((k) => ({ note: `${k}: ${c[k]}` }));
    if (!needsBuild) evidence.push({ note: "build: n/a (interpreted, nothing to compile)" });
    const have = roles.filter((k) => c[k]).length;
    if (c.test && have === roles.length)
      return scored(10, {
        evidence,
        summary: needsBuild
          ? t("test, build et lint définis", "test, build and lint defined")
          : t("test et lint définis (pas de build nécessaire)", "test and lint defined (no build needed)"),
      });
    if (c.test)
      return scored(5, {
        evidence,
        summary: t(
          `Seulement ${have}/${roles.length} commandes (test inclus)`,
          `Only ${have}/${roles.length} commands (test included)`,
        ),
      });
    return scored(0, { evidence, summary: t("Pas de commande de test", "No test command") });
  },
};
