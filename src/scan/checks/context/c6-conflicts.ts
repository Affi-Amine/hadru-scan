import { posix } from "node:path";
import { codeSnippets, NEGATED_LINE, sections } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] −3 per conflict: docs/research/scan-scorecard.md §2.3 C6.
const PENALTY = 3;

const PM_USE = /\b(npm (?:install|ci|run|test|i)\b|pnpm \w+|yarn(?: \w+)?\b|bun (?:run|install|test)\b)/;
const TEST_CMD =
  /\b((?:npm|pnpm|yarn|bun)(?: run)? test\b|pytest\b[^`]*|go test [^`]*|cargo test\b|make test\b|vitest(?: run)?\b|jest\b)/;

export const c6: ScanCheck = {
  id: "C6",
  category: "context",
  risk: "medium",
  title: t("Pas de contradictions entre fichiers", "No conflicts between files"),
  rule: rule("E8"),
  async run(ctx) {
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const conflicts = [];
    const pm = ctx.manifests.packageManager;
    const hasLock = ctx.manifests.lockfiles.some((l) => /pnpm|package-lock|yarn|bun/.test(l));
    for (const f of files) {
      const lines = f.text.split("\n");
      for (const { code, line } of codeSnippets(f.text)) {
        // "Don't use `npm install`" agrees with a pnpm repo.
        if (NEGATED_LINE.test(lines[line - 1] ?? "")) continue;
        const m = code.match(PM_USE);
        const named = m?.[1]?.split(" ")[0];
        if (named && pm && hasLock && named !== pm) {
          conflicts.push({ path: f.path, line, note: `says ${named}, repo uses ${pm}` });
          break; // one per file is enough
        }
      }
    }
    // Root-level files loaded together must agree.
    const roots = files.filter(
      (f) => posix.dirname(f.path) === "." || f.path.startsWith(".github/") || f.path.startsWith(".claude/"),
    );
    const testCmds = new Map<string, string>();
    for (const f of roots) {
      const cmd = codeSnippets(f.text)
        .map((s) => s.code.match(TEST_CMD)?.[1]?.trim())
        .find(Boolean);
      if (cmd) testCmds.set(f.path, cmd);
    }
    if (new Set(testCmds.values()).size > 1)
      conflicts.push({
        note: `different test commands: ${[...testCmds].map(([p, c]) => `${p}: ${c}`).join(" / ")}`,
      });
    for (let i = 0; i < roots.length; i++) {
      for (let j = i + 1; j < roots.length; j++) {
        const a = sections((roots[i] as { text: string }).text);
        const b = sections((roots[j] as { text: string }).text);
        for (const [h, body] of a) {
          const other = b.get(h);
          if (other !== undefined && other !== body && body && other)
            conflicts.push({
              path: (roots[j] as { path: string }).path,
              note: `heading "${h}" differs from ${(roots[i] as { path: string }).path}`,
            });
        }
      }
    }
    return scored(10 - PENALTY * conflicts.length, {
      evidence: conflicts.slice(0, 10),
      summary: conflicts.length
        ? t(`${conflicts.length} contradiction(s)`, `${conflicts.length} conflict(s)`)
        : t("Aucune contradiction", "No conflicts"),
    });
  },
};
