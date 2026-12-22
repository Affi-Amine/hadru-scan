import { existsSync } from "node:fs";
import { join, posix } from "node:path";
import { extractPaths, pathResolves } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] −2 per dead path: docs/research/scan-scorecard.md §2.3 C3.
const PENALTY = 2;

/** Build output, caches and logs: written by a run, so absent from a fresh clone by design. */
const GENERATED_SEGMENT =
  /^(dist|build|out|_site|site-packages|node_modules|target|coverage|\.next|\.nuxt|\.svelte-kit|\.cache|\.turbo|\.logs?|logs|tmp|\.tmp|artifacts|[\w.-]*-(out|output|report|reports|build|dist)|[\w.-]*_report)$/i;
/** Folder names that are a claim about the repo's layout even when the folder is missing. */
const CONVENTIONAL_DIR =
  /^(src|lib|libs|app|apps|packages|pkg|cmd|internal|docs|doc|test|tests|spec|e2e|scripts|script|config|configs|server|client|web|api|components|public|assets|static|tools|bin|examples|crates|modules|services|core|backend|frontend)$/;
/** `x.y.z`, `NN-topic.ts`, `X.json`, `CARGO_MANIFEST_DIR/…`: placeholders and variables, not paths. */
const PLACEHOLDER = (seg: string) =>
  /x\.y\.z/i.test(seg) || /^(N|NN|X|XX|XXX)([-_.]|$)/.test(seg) || /^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(seg);

/**
 * A missing path that does not mean the file was promised by the repo: a bare name or extension in a
 * code span (an example: `file-name.ts`, `.go`), build output, a placeholder, or `owner/repo`.
 * Study of the 500 most-starred repos with agent files (2026-12): these made most of the noise.
 */
function notARepoPromise(path: string, kind: string, isDirAnywhere: (seg: string) => boolean): boolean {
  const segs = path.replace(/\/$/, "").split("/");
  if (/^\.[\w-]+$/.test(path)) return true;
  if (kind === "code" && !path.includes("/")) return true;
  if (segs.some((seg) => GENERATED_SEGMENT.test(seg) || PLACEHOLDER(seg))) return true;
  // `vercel/next.js`: two segments, an unusual first folder the repo has nowhere. `src/x.ts` with no
  // `src/` is still a broken promise.
  const first = segs[0] as string;
  if (kind === "code" && segs.length === 2 && !CONVENTIONAL_DIR.test(first) && !isDirAnywhere(first))
    return true;
  return false;
}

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
    const isDirAnywhere = (seg: string) =>
      ctx.files.isDir(seg) || ctx.files.all.some((p) => p.includes(`/${seg}/`));
    const candidates: { path: string; line: number; note: string; tries: string[] }[] = [];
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
          if (ref.soft || notARepoPromise(ref.path, ref.kind, isDirAnywhere)) {
            checked -= 1; // "no longer exists" / "generated on build" / an example: absence is the point
            continue;
          }
          const clean = ref.path.replace(/\/$/, "");
          const tries = [posix.normalize(posix.join(posix.dirname(f.path), clean)), posix.normalize(clean)];
          candidates.push({ path: f.path, line: ref.line, note: found.path, tries });
        }
      }
    }
    // Gitignored paths (`.env`, `*.local.json`) are local by design: one `git check-ignore` for all.
    const allTries = [...new Set(candidates.flatMap((c) => c.tries))].filter((p) => !p.startsWith(".."));
    const ignored = new Set(
      allTries.length
        ? (await ctx.git.run(["check-ignore", "--no-index", "--", ...allTries])).split("\n").filter(Boolean)
        : [],
    );
    for (const c of candidates) {
      if (c.tries.some((p) => ignored.has(p))) checked -= 1;
      else dead.push({ path: c.path, line: c.line, note: c.note });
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
