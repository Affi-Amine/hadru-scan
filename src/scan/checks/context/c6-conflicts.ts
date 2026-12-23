import { posix } from "node:path";
import { codeSnippets, extractCommands, NEGATED_LINE, sections } from "../../detectors/context-files.js";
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
    // `pytest` for the backend and `pnpm test` for the frontend is two languages, not a contradiction.
    const byEco = new Map<string, [string, string][]>();
    for (const [p, c] of testCmds)
      byEco.set(testEcosystem(c), [...(byEco.get(testEcosystem(c)) ?? []), [p, c]]);
    for (const list of byEco.values())
      if (new Set(list.map(([, c]) => c)).size > 1)
        conflicts.push({
          note: `different test commands: ${list.map(([p, c]) => `${p}: ${c}`).join(" / ")}`,
        });
    for (let i = 0; i < roots.length; i++) {
      for (let j = i + 1; j < roots.length; j++) {
        const a = sections((roots[i] as { text: string }).text);
        const b = sections((roots[j] as { text: string }).text);
        // Same heading, different commands: the agent can't follow both. Reworded prose is not a conflict.
        for (const [h, body] of a) {
          const other = b.get(h);
          if (other === undefined || other === body) continue;
          const ca = extractCommands(body).map((c) => c.raw);
          const cb = extractCommands(other).map((c) => c.raw);
          if (!ca.length || !cb.length || ca.some((c) => cb.includes(c))) continue;
          const pi = (roots[i] as { path: string }).path;
          const pj = (roots[j] as { path: string }).path;
          conflicts.push({
            path: pj,
            note: `heading "${h}": ${pj} says ${cb.join(", ")}, ${pi} says ${ca.join(", ")}`,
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

function testEcosystem(cmd: string): string {
  if (cmd.startsWith("pytest")) return "python";
  if (cmd.startsWith("go ")) return "go";
  if (cmd.startsWith("cargo")) return "rust";
  if (cmd.startsWith("make")) return "make";
  return "js";
}
