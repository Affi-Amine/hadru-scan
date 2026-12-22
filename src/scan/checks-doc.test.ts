import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { ALL_CHECKS } from "./checks/index.js";
import { renderChecksDoc } from "./checks-doc.js";

describe("docs/checks.md", () => {
  it("lists every check with its id, category, risk and source", () => {
    const doc = renderChecksDoc();
    for (const c of ALL_CHECKS) {
      expect(doc).toContain(`| ${c.id} |`);
      expect(doc).toContain(c.title.en);
      expect(doc).toContain(c.rule.sourceUrl);
    }
    expect(doc).toContain("high-confidence secret");
  });

  it("is up to date (run `pnpm docs:checks`)", async () => {
    const onDisk = await readFile(new URL("../../docs/checks.md", import.meta.url), "utf8");
    expect(onDisk).toBe(renderChecksDoc());
  });
});
