import { TOOL_SIGNATURES } from "../../detectors/tools.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

const AI_IN_CI = TOOL_SIGNATURES.flatMap((s) => s.ciPatterns);
const UNTRUSTED = new Set([
  "pull_request_target",
  "issue_comment",
  "issues",
  "discussion_comment",
  "pull_request_review_comment",
]);

export const d8: ScanCheck = {
  id: "D8",
  category: "guardrails",
  risk: "critical",
  title: t("Les agents en CI ne peuvent pas être détournés", "CI agents can't be hijacked"),
  rule: rule("E36"),
  async run(ctx) {
    const ai = ctx.facts.workflows.filter((w) => AI_IN_CI.some((re) => re.test(w.text)));
    if (!ai.length) return notApplicable(t("Aucun agent IA en CI", "No AI agent in CI"));
    const risky = ai.filter(
      (w) => w.triggers.some((tr) => UNTRUSTED.has(tr)) && (w.writePermissions || w.usesSecrets),
    );
    const evidence = risky.map((w) => ({
      path: w.path,
      note: `${w.triggers.filter((tr) => UNTRUSTED.has(tr)).join(",")} + ${w.writePermissions ? "write permissions" : "secrets"}`,
    }));
    if (!risky.length) return scored(10, { summary: t("Déclencheurs sûrs", "Safe triggers") });
    return scored(0, {
      evidence,
      summary: t(
        `${risky.length} workflow(s) IA exposé(s) à l'injection`,
        `${risky.length} AI workflow(s) open to prompt injection`,
      ),
    });
  },
};
