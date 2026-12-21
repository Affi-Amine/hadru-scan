import { CARD_CAP_TND, estimateCost, SCORING_BAND } from "../../cost.js";
import { rule } from "../../rules.js";
import { type CheckOutcome, notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { costSkipped, num } from "../util.js";

// [opinion] covered → 10, ≤ 3× the card cap → 5, else 0: docs/research/scan-scorecard.md §2.3 F5.
const OK_MULTIPLE = 3;
const scoreOf = (multiple: number) => (multiple <= 1 ? 10 : multiple <= OK_MULTIPLE ? 5 : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

export const f5: ScanCheck = {
  id: "F5",
  category: "cost",
  risk: "medium",
  title: t("Exposition annuelle estimée vs plafond carte", "Estimated annual exposure vs card cap"),
  rule: rule("E30"),
  async run(ctx) {
    const skip = costSkipped(ctx);
    if (skip) return notApplicable(skip);
    const team = ctx.facts.team;
    // Declared spend (answers file) is what the company pays today; it scores on the same scale.
    const spend = ctx.facts.answers?.monthlySpendTnd;
    const spendMultiple = spend === null || spend === undefined ? null : (spend * 12) / CARD_CAP_TND;
    const spendLine =
      spendMultiple === null
        ? null
        : t(
            `dépense déclarée ${num(spendMultiple).fr} × le plafond`,
            `declared spend ${num(spendMultiple).en} × the cap`,
          );
    const spendEvidence =
      spendMultiple === null
        ? []
        : [{ metric: { name: "declared spend × card cap", value: r1(spendMultiple) }, note: "declared" }];
    if (!team.n) {
      if (spendMultiple !== null && spendLine)
        return scored(scoreOf(spendMultiple), {
          confidence: "declared",
          evidence: spendEvidence,
          summary: t(
            `${spendLine.fr} (équipe inconnue : passer --team-size N)`,
            `${spendLine.en} (team unknown: pass --team-size N)`,
          ),
        });
      return notApplicable(
        t(
          "Aucun auteur régulier (≥ 3 commits en 90 j) : passer --team-size N",
          "No regular author (≥ 3 commits in 90 days): pass --team-size N",
        ),
      );
    }
    const band = estimateCost(ctx.facts.history.stats, ctx.options.fx, team).scenarios.find(
      (s) => s.id === SCORING_BAND,
    );
    if (!band) return notApplicable(t("Bande de prix absente", "Price band missing"));
    const mid = (band.capMultiple[0] + band.capMultiple[1]) / 2;
    const s = Math.min(scoreOf(mid), spendMultiple === null ? 10 : scoreOf(spendMultiple));
    const who =
      team.source === "flag"
        ? t(`${team.n} dev(s) (--team-size)`, `${team.n} developer(s) (--team-size)`)
        : team.source === "declared"
          ? t(`${team.n} dev(s) (déclaré)`, `${team.n} developer(s) (declared)`)
          : t(
              `~${team.n} dev(s) estimé(s) (auteurs ≥ 3 commits en 90 j)`,
              `~${team.n} developer(s), estimated (authors with ≥ 3 commits in 90 days)`,
            );
    const lo = num(band.capMultiple[0]);
    const hi = num(band.capMultiple[1]);
    const confidence: CheckOutcome["confidence"] =
      team.source === "flag" ? "detected" : team.source === "declared" ? "declared" : "inferred";
    return scored(s, {
      confidence,
      evidence: [{ metric: { name: "card cap multiple (agentic, mid)", value: r1(mid) } }, ...spendEvidence],
      summary: t(
        `${who.fr} : ${lo.fr}–${hi.fr} × le plafond carte${spendLine ? ` ; ${spendLine.fr}` : ""}`,
        `${who.en}: ${lo.en}–${hi.en} × the card cap${spendLine ? `; ${spendLine.en}` : ""}`,
      ),
    });
  },
};
