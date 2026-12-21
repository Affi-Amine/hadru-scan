import type { Evidence } from "../../../core/index.js";
import type { GitleaksStatus } from "../../gitleaks.js";
import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";

/** Which scanners ran, appended to the summary; the report reads the `gitleaks: …` evidence note. */
const SCANNER: Record<GitleaksStatus, [string, string]> = {
  used: ["règles intégrées + gitleaks", "built-in rules + gitleaks"],
  absent: [
    "gitleaks non installé : règles intégrées seulement",
    "gitleaks not installed: built-in rules only",
  ],
  skipped: [
    "gitleaks désactivé (--no-gitleaks) : règles intégrées seulement",
    "gitleaks skipped (--no-gitleaks): built-in rules only",
  ],
  failed: ["gitleaks en échec : règles intégrées seulement", "gitleaks failed: built-in rules only"],
};

export const d1: ScanCheck = {
  id: "D1",
  category: "guardrails",
  risk: "critical",
  title: t("Aucun secret dans le code ou l'historique", "No secrets in tree or history"),
  rule: rule("E33"),
  async run(ctx) {
    const s = ctx.facts.secrets;
    const status = ctx.facts.gitleaks;
    const [scFr, scEn] = SCANNER[status];
    const partial: Evidence[] = [
      ...(ctx.git.partialClone
        ? [{ note: "partial clone: history not scanned (would download blobs)" }]
        : []),
      { note: `gitleaks: ${status}` },
    ];
    const withScanner = (fr: string, en: string) => t(`${fr} · ${scFr}`, `${en} · ${scEn}`);
    if (!s.length)
      return scored(10, {
        evidence: partial,
        summary: ctx.git.partialClone
          ? withScanner(
              "Aucun secret dans le code (historique non lu : clone partiel)",
              "No secret in the tree (history not read: partial clone)",
            )
          : withScanner("Aucun secret trouvé", "No secret found"),
      });
    const high = s.filter((x) => x.confidence === "high");
    const review = s.filter((x) => x.confidence !== "high");
    // High-confidence first so the fix points at a real key. Path, line, rule and a hash prefix only.
    const evidence: Evidence[] = [...high, ...review].slice(0, 19).map((x) => ({
      path: x.path,
      line: x.line,
      fingerprint: x.fingerprint,
      note:
        (x.commit ? `${x.ruleId} @ ${x.commit}` : x.ruleId) +
        (x.confidence === "high" ? "" : `, à vérifier / to review: ${x.reason ?? "low confidence"}`),
    }));
    evidence.push(...partial);
    // "To review" matches (test/fixture paths, placeholders, dev defaults, sample GUIDs, test keys) are
    // listed but cost nothing: only high-confidence secrets lower the score and cap the grade.
    if (!high.length)
      return scored(10, {
        evidence,
        confidence: "inferred",
        summary: withScanner(
          `Aucun secret certain ; ${review.length} correspondance(s) à vérifier (tests, exemples, valeurs de dev), sans effet sur la note`,
          `No high-confidence secret; ${review.length} match(es) to review (tests, examples, dev defaults), not scored`,
        ),
      });
    const inHistory = high.filter((x) => x.commit).length;
    const extra = review.length
      ? [`, ${review.length} à vérifier`, `, ${review.length} to review`]
      : ["", ""];
    return scored(0, {
      capsGradeAt: "D",
      evidence,
      summary: withScanner(
        `${high.length} secret(s) probable(s), dont ${inHistory} dans l'historique${extra[0]}`,
        `${high.length} likely secret(s), ${inHistory} in history only${extra[1]}`,
      ),
    });
  },
};
