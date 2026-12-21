import { posix } from "node:path";
import { extractCommands } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] −2 per broken command: docs/research/scan-scorecard.md §2.3 C2. Alone it let a file whose
// only npm command is dead score 8 (category A): an agent that runs a missing command fails its loop, so
// any broken command also caps C2 at 5, and the share of commands that resolve caps it further.
const PENALTY = 2;
const BROKEN_CAP = 5;

/** 10 when every command resolves; otherwise the lowest of 5, 10 × share resolved, 10 − 2 × broken. */
export function commandScore(checked: number, broken: number): number {
  if (!broken) return 10;
  return Math.min(BROKEN_CAP, (10 * (checked - broken)) / checked, 10 - PENALTY * broken);
}

export const c2: ScanCheck = {
  id: "C2",
  category: "context",
  risk: "high",
  title: t("Les commandes citées existent", "Commands in context files exist"),
  rule: rule("E8"),
  async run(ctx) {
    if (!ctx.facts.contextFiles.length)
      return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const m = ctx.manifests;
    let checked = 0;
    const broken = [];
    for (const f of ctx.facts.contextFiles) {
      // Nested AGENTS.md files describe their own package; resolve scripts there first.
      const dir = posix.dirname(f.path) === "." ? "" : posix.dirname(f.path);
      for (const c of extractCommands(f.text)) {
        checked += 1;
        let ok: boolean;
        if (c.runner === "make") ok = m.makeTargets.includes(c.name);
        else if (c.runner === "just") ok = m.justRecipes.includes(c.name);
        else {
          const pkgs = m.nodePackages.filter(
            (p) => p.dir === dir || p.dir === "" || dir.startsWith(`${p.dir}/`),
          );
          ok = (pkgs.length ? pkgs : m.nodePackages).some((p) => p.scripts[c.name] !== undefined);
          // `pnpm <bin>` runs a local binary when no script matches.
          if (!ok && (c.runner === "pnpm" || c.runner === "yarn"))
            ok = m.nodePackages.some((p) => p.deps.includes(c.name));
        }
        if (!ok) broken.push({ path: f.path, line: c.line, note: c.raw });
      }
    }
    if (!checked) return notApplicable(t("Aucune commande citée", "No commands referenced"));
    return scored(commandScore(checked, broken.length), {
      evidence: broken.slice(0, 10),
      summary: broken.length
        ? t(
            `${broken.length} commande(s) introuvable(s) sur ${checked}`,
            `${broken.length} of ${checked} commands don't exist`,
          )
        : t(`${checked} commandes vérifiées`, `${checked} commands resolve`),
    });
  },
};
