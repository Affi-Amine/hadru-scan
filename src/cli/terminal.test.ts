import { describe, expect, it } from "vitest";
import type { ScanReport } from "../core/index.js";
import { L } from "../report/scorecard.js";
import { renderTerminal, useColor } from "./terminal.js";
import { baseReport } from "./test-helpers.js";

const ESC = String.fromCharCode(27);
const ANSI = new RegExp(`${ESC}\\[[0-9;]*m`, "g");
const strip = (s: string) => s.replace(ANSI, "");

function report(patch: Partial<ScanReport> = {}): ScanReport {
  return {
    ...structuredClone(baseReport),
    overall: { score: 40, uncappedScore: 40, grade: "F", confidence: "detected", capsApplied: [] },
    categories: [
      { category: "verification", weight: 30, score: 56, grade: "F", confidence: "detected" },
      { category: "guardrails", weight: 20, score: 48, grade: "F", confidence: "detected" },
      { category: "cost", weight: 10, score: null, grade: null, confidence: "detected" },
    ],
    ...patch,
  };
}

const fix = (effortHours: [number, number], pointsGained: number) => ({
  ...structuredClone(baseReport.topFixes[0] as ScanReport["topFixes"][number]),
  effortHours,
  pointsGained,
});

describe("renderTerminal", () => {
  it("renders grade, score and verdict", () => {
    const out = renderTerminal(report(), { lang: "en", color: false });
    expect(out).toContain("40/100");
    expect(out).toContain(L.en.verdict.F);
  });

  it("one row per category with a 10-cell bar", () => {
    const out = renderTerminal(report(), { lang: "en", color: false });
    const row = out.split("\n").find((l) => l.includes(L.en.cats.verification));
    expect(row).toContain("██████░░░░");
    expect(row).toContain(" 56");
  });

  it("n/a category", () => {
    const out = renderTerminal(report(), { lang: "en", color: false });
    const row = out.split("\n").find((l) => l.includes(L.en.cats.cost));
    expect(row).toContain("░░░░░░░░░░");
    expect(row).toContain("n/a");
  });

  it("top fixes with effort and gain", () => {
    const out = renderTerminal(report({ topFixes: [fix([0.25, 0.5], 9), fix([1, 2], 4)] }), {
      lang: "en",
      color: false,
    });
    expect(out).toContain("Top fixes");
    expect(out).toContain("15–30 min");
    expect(out).toContain("+9");
    expect(out).toContain("1–2 h");
  });

  it("no fixes block when topFixes is empty", () => {
    const out = renderTerminal(report({ topFixes: [] }), { lang: "en", color: false });
    expect(out).not.toContain("Top fixes");
  });

  it("shows the report path when given", () => {
    const out = renderTerminal(report(), { lang: "en", color: false, reportDir: ".hx/scans/x" });
    expect(out).toContain("Full report →\n .hx/scans/x");
  });

  it("rounds fractional scores like the scorecard", () => {
    const r = report();
    r.overall.score = 39.9;
    r.categories[0] = { ...(r.categories[0] as ScanReport["categories"][number]), score: 55.6 };
    const out = renderTerminal(r, { lang: "en", color: false });
    expect(out).toContain("40/100");
    expect(out).not.toContain("39.9");
    expect(out).not.toContain("55.6");
    expect(out).toContain("██████░░░░   56");
  });

  it("no ANSI when color is false", () => {
    expect(renderTerminal(report(), { lang: "en", color: false })).not.toContain(`${ESC}[`);
  });

  it("ANSI when color is true", () => {
    expect(renderTerminal(report(), { lang: "en", color: true })).toMatch(new RegExp(`${ESC}\\[3[123]m`));
  });

  it("long repo name is truncated", () => {
    const r = report();
    r.repo.name = `acme/${"x".repeat(80)}`;
    const out = renderTerminal(r, { lang: "en", color: true });
    for (const line of out.split("\n")) expect(strip(line).length).toBeLessThanOrEqual(100);
    expect(out.split("\n")[0]).toContain("…");
  });

  it("report path is never truncated and never widens a line past 100 columns", () => {
    const dir = `.hx/scans/20261222-000000-${"x".repeat(90)}`;
    const out = renderTerminal(report(), { lang: "en", color: false, reportDir: dir });
    expect(out).toContain(dir);
    for (const line of out.split("\n")) if (!line.includes(dir)) expect(line.length).toBeLessThanOrEqual(100);
    expect(
      out
        .split("\n")
        .find((l) => l.includes(dir))
        ?.trim(),
    ).toBe(dir);
  });

  it("french labels", () => {
    const out = renderTerminal(report(), { lang: "fr", color: false });
    expect(out).toContain(L.fr.cats.verification);
    expect(out).toContain("hors ligne");
  });
});

describe("useColor", () => {
  it("respects NO_COLOR, TTY and --ci", () => {
    expect(useColor({ NO_COLOR: "1" }, true, false)).toBe(false);
    expect(useColor({}, false, false)).toBe(false);
    expect(useColor({}, true, true)).toBe(false);
    expect(useColor({}, true, false)).toBe(true);
  });
});
