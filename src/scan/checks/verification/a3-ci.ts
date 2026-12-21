import { prAssumption, TEST_CMD, type Workflow } from "../../detectors/ci.js";
import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";
import { lintRuns } from "../util.js";

export const a3: ScanCheck = {
  id: "A3",
  category: "verification",
  risk: "critical",
  title: t("La CI lance tests et lint sur chaque PR", "CI runs tests and lint on PRs"),
  rule: rule("E15"),
  async run(ctx) {
    const wfs = ctx.facts.workflows;
    if (!wfs.length) return scored(0, { summary: t("Aucune CI trouvée", "No CI found") });
    const c = ctx.manifests.commands;
    const runs = (text: string, re: RegExp, cmd?: string) => re.test(text) || (!!cmd && text.includes(cmd));
    // runText: the workflow plus the package/composer scripts it calls (`npm run ci:backend:test`).
    const allText = wfs.map((w) => w.runText).join("\n");
    const onPr = (ws: Workflow[]) => {
      const text = ws.map((w) => w.runText).join("\n");
      return {
        tests: runs(text, TEST_CMD, c.test),
        lint: lintRuns(ctx, text) || (!!c.lint && text.includes(c.lint)),
      };
    };
    const pr = wfs.filter((w) => w.onPr);
    const { tests: prTests, lint: prLint } = onPr(pr);
    // When the credit depends on a PR build we only assume (Jenkins, Azure, CircleCI), say so.
    const sure = onPr(pr.filter((w) => !w.prAssumed));
    const assumptions =
      sure.tests === prTests && sure.lint === prLint
        ? []
        : [...new Set(pr.filter((w) => w.prAssumed).map((w) => w.provider))].map(prAssumption);
    const evidence = wfs.map((w) => ({
      path: w.path,
      note: w.onPr ? (w.prAssumed ? "runs on PR (assumed)" : "runs on PR") : "not on PR",
    }));
    if (prTests && prLint)
      return scored(10, {
        evidence,
        assumptions,
        summary: t("Tests et lint sur chaque PR", "Tests and lint on every PR"),
      });
    if (prTests)
      return scored(5, {
        evidence,
        assumptions,
        summary: t("Tests en CI sur PR, pas de lint", "Tests on PRs, no lint"),
      });
    if (runs(allText, TEST_CMD, c.test))
      return scored(5, {
        evidence,
        summary: t("Tests en CI, mais pas sur les PR", "Tests in CI, but not on PRs"),
      });
    return scored(0, { evidence, summary: t("La CI ne lance pas les tests", "CI does not run the tests") });
  },
};
