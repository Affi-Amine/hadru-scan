import { existsSync } from "node:fs";
import { join, posix } from "node:path";
import { extractPaths, pathResolves } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] −2 per dead path: docs/research/scan-scorecard.md §2.3 C3.
const PENALTY = 2;

export const c3: ScanCheck = {
  id: "C3",
  category: "context",
  risk: "medium",
  title: t("Les chemins cités existent", "Paths referenced exist"),
  rule: rule("E8"),
  async run(ctx) {
    if (!ctx.facts.contextFiles.length)
      return notApplicable(t("Aucun fichier de contexte", "No context file"));
    let checked = 0;
    const dead = [];
    // `vite-plus/test`, `@scope/pkg/sub`: module specifiers of declared dependencies, not paths.
    const deps = new Set([
      ...ctx.manifests.nodePackages.flatMap((p) => p.deps),
      ...(ctx.manifests.stacks.php?.deps ?? []),
    ]);
    const isSpecifier = (ref: string) => {
      const parts = ref.split("/");
      return deps.has(parts[0] as string) || deps.has(parts.slice(0, 2).join("/"));
    };
    // `completed/success`: no extension, no trailing slash and a first segment the repo does not have is a
    // word pair, not a path. A dead `src/old` or `docs/x.md` is still reported.
    const wordPair = (ref: string) =>
      !ref.endsWith("/") &&
      !/\.[\w-]+$/.test(ref) &&
      !ctx.files.isDir(ref.split("/")[0] as string) &&
      !ctx.files.exists(ref.split("/")[0] as string);
    // `replica/docs/x.md` in the `replica` repo: written from the parent folder, the repo name is a prefix.
    const self = `${posix.basename(ctx.root)}/`;
    for (const f of ctx.facts.contextFiles) {
      for (const found of extractPaths(f.text)) {
        const ref = found.path.startsWith(self)
          ? { ...found, path: found.path.slice(self.length) || "." }
          : found;
        if (ref.kind === "code" && ref.path.includes("/") && (isSpecifier(ref.path) || wordPair(ref.path)))
          continue;
        checked += 1;
        // Untracked or ignored paths (e.g. node_modules/…) still exist for the agent: stat as a fallback.
        const onDisk = [posix.join(posix.dirname(f.path), ref.path), ref.path].some((p) =>
          existsSync(join(ctx.root, p)),
        );
        if (!onDisk && !pathResolves(ctx.files, f.path, ref.path)) {
          if (ref.soft) {
            checked -= 1; // "no longer exists" / "generated on build": absence is the point
            continue;
          }
          dead.push({ path: f.path, line: ref.line, note: found.path });
        }
      }
    }
    if (!checked) return notApplicable(t("Aucun chemin cité", "No paths referenced"));
    return scored(10 - PENALTY * dead.length, {
      evidence: dead.slice(0, 10),
      summary: dead.length
        ? t(
            `${dead.length} chemin(s) mort(s) sur ${checked}`,
            `${dead.length} of ${checked} paths don't exist`,
          )
        : t(`${checked} chemins vérifiés`, `${checked} paths resolve`),
    });
  },
};
