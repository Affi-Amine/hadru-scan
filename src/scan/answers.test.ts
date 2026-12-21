import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadScanAnswers, type ScanAnswers, ScanReport } from "../core/index.js";
import { answersTemplate } from "./answers.js";
import { FIX_CATALOG } from "./fixes.js";
import { scan } from "./scan.js";
import { makeRepo } from "./test-helpers.js";

const NOW = new Date("2026-10-28T10:00:00Z");
const finding = (r: ScanReport, id: string) => {
  const f = r.findings.find((x) => x.checkId === id);
  if (!f) throw new Error(`no finding ${id}`);
  return f;
};

/** A private app with one regular author and no AI config. */
const app = () =>
  makeRepo(
    { "package.json": JSON.stringify({ name: "app", private: true }) },
    [0, 1, 2].map((i) => ({ files: { "index.js": `${i};\n` } })),
  );

describe("answers file (--answers)", () => {
  it("the init-answers template parses as 'nothing answered'", async () => {
    const file = join(await mkdtemp(join(tmpdir(), "hx-answers-")), "answers.yaml");
    await writeFile(file, answersTemplate());
    expect(await loadScanAnswers(file)).toEqual({
      teamSize: null,
      aiTools: null,
      clientAiClause: null,
      usDataTransfer: null,
      monthlySpendTnd: null,
    });
  });

  it("rejects an invalid answer with the field name", async () => {
    const file = join(await mkdtemp(join(tmpdir(), "hx-answers-")), "answers.yaml");
    await writeFile(file, "clientAiClause: maybe\n");
    await expect(loadScanAnswers(file)).rejects.toThrow(/clientAiClause/);
  });

  it("without answers, nothing changes: E7 n/a, no declared finding, answers null", async () => {
    const r = await scan(await app(), { now: NOW });
    expect(r.answers).toBeNull();
    expect(finding(r, "E7").status).toBe("n/a");
    expect(r.findings.some((f) => f.confidence === "declared")).toBe(false);
    expect(r.cost.declaredSpend).toBeNull();
  });

  it("team size feeds F5 as declared; --team-size still wins", async () => {
    const dir = await app();
    const r = await scan(dir, { now: NOW, answers: { teamSize: 3 } });
    expect([r.cost.teamSize, r.cost.teamSizeSource]).toEqual([3, "declared"]);
    expect(finding(r, "F5").confidence).toBe("declared");
    expect(finding(r, "F5").summary?.en).toContain("3 developer(s) (declared)");
    const flag = await scan(dir, { now: NOW, teamSize: 5, answers: { teamSize: 3 } });
    expect([flag.cost.teamSize, flag.cost.teamSizeSource]).toEqual([5, "flag"]);
  });

  it("personal accounts and free tiers fail E7 as unmanaged usage; company seats only do not", async () => {
    const dir = await app();
    const r = await scan(dir, {
      now: NOW,
      answers: {
        aiTools: [
          { tool: "GitHub Copilot", billing: "company" },
          { tool: "ChatGPT", billing: "personal" },
          { tool: "Claude", billing: "free" },
        ],
      },
    });
    const e7 = finding(r, "E7");
    expect([e7.status, e7.score, e7.confidence]).toEqual(["fail", 0, "declared"]);
    expect(e7.summary?.en).toBe(
      "Unmanaged usage: ChatGPT, Claude on personal accounts or free tiers (declared)",
    );
    expect(e7.summary?.fr).toContain("Usage hors contrôle");
    // Ranked by points per hour like every fix; the catalog has one for E7.
    expect(FIX_CATALOG.E7?.(e7).title.en).toBe("Move AI use to company accounts");

    const seats = await scan(dir, {
      now: NOW,
      answers: { aiTools: [{ tool: "GitHub Copilot", billing: "company" }] },
    });
    expect(finding(seats, "E7").status).toBe("n/a");
  });

  it("a client clause restricting AI, plus AI use, gives the client-restricted cap (D), marked declared", async () => {
    const dir = await app();
    const answers: ScanAnswers = {
      clientAiClause: "prior-approval",
      aiTools: [{ tool: "Cursor", billing: "company" }],
    };
    const r = await scan(dir, { now: NOW, answers });
    const e5 = finding(r, "E5");
    expect([e5.status, e5.capsGradeAt, e5.confidence]).toEqual(["fail", "D", "declared"]);
    expect(r.overall.capsApplied).toContainEqual({ checkId: "E5", grade: "D" });
    expect(r.overall.score).toBeLessThanOrEqual(69);
    expect(r.topFixes[0]?.id).toBe("fix-e5");
    expect(r.topFixes[0]?.title.en).toBe("Get the client's written approval for AI");

    // Same clause, no AI anywhere: pass. Disclosure only: partial, no cap.
    const none = await scan(dir, { now: NOW, answers: { clientAiClause: "banned" } });
    expect([finding(none, "E5").status, finding(none, "E5").capsGradeAt]).toEqual(["pass", undefined]);
    const disclose = await scan(dir, { now: NOW, answers: { ...answers, clientAiClause: "disclosure" } });
    expect([finding(disclose, "E5").score, disclose.overall.capsApplied]).toEqual([5, []]);
  });

  it("a repo declared internal in .hx/policy.yaml is not client work: the clause does not cap it", async () => {
    const dir = await makeRepo({ ".hx/policy.yaml": "scope: internal\n", "CLAUDE.md": "# x\n" }, [
      { files: { "a.js": "1;\n" } },
    ]);
    const r = await scan(dir, { now: NOW, answers: { clientAiClause: "banned" } });
    expect(r.overall.capsApplied.map((c) => c.checkId)).not.toContain("E5");
  });

  it("declared spend is compared with the estimate and the card cap, and can lower F5", async () => {
    const dir = await app();
    const r = await scan(dir, { now: NOW, answers: { teamSize: 1, monthlySpendTnd: 3000 } });
    // 1 dev at $150–250 → 5,384–8,973 TND/year, under the cap (F5 would be 10). 36,000 TND/year is 3.6×.
    expect(r.cost.declaredSpend).toEqual({
      tndPerMonth: 3000,
      tndPerYear: 36000,
      capMultiple: 3.6,
      vsTypical: "above",
    });
    expect(finding(r, "F5").score).toBe(0);
    expect(finding(r, "F5").summary?.en).toContain("declared spend 3.6 × the cap");
    expect(() => ScanReport.parse(r)).not.toThrow();
    expect(r.answers).toEqual({ teamSize: 1, monthlySpendTnd: 3000 });
  });
});
