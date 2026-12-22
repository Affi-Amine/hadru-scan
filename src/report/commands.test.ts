import { describe, expect, it } from "vitest";
import { baseReport } from "../cli/test-helpers.js";
import type { ScanReport } from "../core/index.js";
import { answersTemplate } from "../scan/index.js";
import { renderScorecard } from "./scorecard.js";
import { renderScorecardHtml } from "./scorecard-html.js";

// Every command a report tells the reader to run must exist in this package's CLI.
const PRIVATE = /hadru (scan|eval|report|init|context)\b|hx (scan|eval)\b/;

function withEvalFix(): ScanReport {
  const r = structuredClone(baseReport);
  r.topFixes = r.topFixes.map((f) => ({ ...f, measureWithEval: true }));
  return r;
}

describe("commands shown to the reader", () => {
  for (const lang of ["en", "fr"] as const) {
    it(`markdown scorecard (${lang}) only names hadru-scan commands`, () => {
      const md = renderScorecard(withEvalFix(), { lang });
      expect(md).not.toMatch(PRIVATE);
      expect(md).toContain("hadru-scan init-answers");
    });

    it(`html scorecard (${lang}) only names hadru-scan commands`, () => {
      const html = renderScorecardHtml(withEvalFix(), { lang });
      expect(html).not.toMatch(PRIVATE);
    });
  }

  it("the re-run hint matches the infinitive actions and promises a score, not a grade", () => {
    const fr = renderScorecard(withEvalFix(), { lang: "fr" });
    const en = renderScorecard(withEvalFix(), { lang: "en" });
    expect(fr).toContain("puis relancer le scan pour voir le nouveau score");
    expect(en).toContain("then scan again to see the new score");
  });

  it("answers template names hadru-scan", () => {
    const t = answersTemplate();
    expect(t).not.toMatch(PRIVATE);
    expect(t).toContain("hadru-scan <repo> --answers answers.yaml");
  });
});
