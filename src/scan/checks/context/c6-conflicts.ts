import { posix } from "node:path";
import { codeSnippets, extractCommands, NEGATED_LINE, sections } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] −3 per conflict: docs/research/scan-scorecard.md §2.3 C6.
const PENALTY = 3;

// A bare install with another package manager writes the wrong lockfile. `npm run x`, `npm i -g tool` and
// `npm install some-package` (end-user instructions) are not conflicts.
const BARE_INSTALL =
  /^(npm (?:install|i|ci)|pnpm (?:install|i)|yarn(?: install)?|bun (?:install|i))(?:\s+--?[\w-]+(?:=\S+)?)*$/;
const PMS = ["npm", "pnpm", "yarn", "bun"];
const TEST_CMD =
  /\b((?:npm|pnpm|yarn|bun)(?: run)? test\b|pytest(?![.\w])[^`]*|go test [^`]*|cargo test\b|make test\b|vitest(?: run)?\b|jest\b)/;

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
        const install = code
          .split(/&&|\|\||;|\|/)
          .map((part) => part.trim())
          .find((part) => BARE_INSTALL.test(part) && !/\s(-g|--global)\b/.test(part));
        const named = install?.split(" ")[0];
        // A nested app with its own lockfile (`apps/console/bun.lock`) has its own package manager.
        const localPm = nearestPackageManager(ctx.files, f.path) ?? (hasLock ? pm : null);
        if (named && localPm && named !== localPm) {
          conflicts.push({ path: f.path, line, note: `says ${named}, repo uses ${localPm}` });
          break; // one per file is enough
        }
      }
    }
    // Root-level files loaded together must agree.
    // Scoped rule files (`.github/instructions/*`, `.claude/rules/*`, `.cursor/rules/*`) apply to parts of
    // the repo: a frontend and a backend file may name different commands.
    const roots = files.filter(
      (f) =>
        !/(^|\/)(instructions|rules)\//.test(f.path) &&
        (posix.dirname(f.path) === "." || f.path.startsWith(".github/") || f.path.startsWith(".claude/")),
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
    // `go test ./...` vs `go test ./cmd/x` is a scope and `pnpm test` vs `vitest run` a script and its
    // runner: only two different package managers or two different runners disagree.
    for (const list of byEco.values()) {
      const tools = list.map(([, c]) => c.split(/\s+/)[0] as string);
      const pms = new Set(tools.filter((x) => PMS.includes(x)));
      const runners = new Set(tools.filter((x) => !PMS.includes(x)));
      if (pms.size > 1 || runners.size > 1)
        conflicts.push({
          note: `different test commands: ${list.map(([p, c]) => `${p}: ${c}`).join(" / ")}`,
        });
    }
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

const LOCK_PM: [string, string][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["package-lock.json", "npm"],
];

/** Package manager of the closest folder (the file's own, then its parents, below the root) with a lockfile. */
function nearestPackageManager(files: { exists(p: string): boolean }, path: string): string | null {
  let dir = posix.dirname(path);
  while (dir !== "." && dir !== "") {
    for (const [lock, pm] of LOCK_PM) if (files.exists(`${dir}/${lock}`)) return pm;
    dir = posix.dirname(dir);
  }
  return null;
}
