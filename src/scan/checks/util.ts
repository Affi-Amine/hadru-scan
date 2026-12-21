import type { AiTool, Bilingual } from "../../core/index.js";
import { DOTNET_BUILD_CMD, JVM_BUILD_CMD, LINT_CMD } from "../detectors/ci.js";
import { type ScanContext, t } from "../types.js";

/**
 * Test files: test folders (`tests/`, `src/test/`, `*.Tests/` .NET projects), `*.test.*`/`*.spec.*`,
 * `_test.go`, `test_*.py`, JUnit/xUnit/PHPUnit class names (`FooTest.java`, `FooTests.cs`, `FooIT.java`, `FooTest.php`).
 */
export const TEST_FILE =
  /(^|\/)(__tests__|tests?|spec|src\/test|[\w.]+\.(Unit|Integration|Functional)?Tests?)\/|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$|(Tests?|IT)\.(java|kt|cs)$|Test\.php$|_spec\.rb$|_test\.exs$/;

/**
 * Paths matching `pattern` (a file name or glob, gitignore syntax) at the repo root or at the root of a
 * sub-project / workspace package (`api/ruff.toml`, `mobile/.nvmrc`).
 */
export function inProjects(ctx: ScanContext, pattern: string): string[] {
  return [
    ...new Set(
      ["", ...ctx.manifests.projectDirs].flatMap((d) => ctx.files.list(`/${d ? `${d}/` : ""}${pattern}`)),
    ),
  ];
}

/** package.json of the root and of each sub-project / workspace package. */
export function projectPackages(ctx: ScanContext) {
  const dirs = new Set(["", ...ctx.manifests.projectDirs]);
  return ctx.manifests.nodePackages.filter((p) => dirs.has(p.dir));
}

export function ciText(
  ctx: ScanContext,
  filter: (w: ScanContext["facts"]["workflows"][number]) => boolean = () => true,
): string {
  return ctx.facts.workflows
    .filter(filter)
    .map((w) => w.runText)
    .join("\n");
}

/**
 * True when `text` (CI or hooks) runs a linter: a lint command, a Maven/Gradle build whose lint plugins
 * (Checkstyle, Spotless, PMD…) are bound to the lifecycle, or a .NET build that fails on analyzer warnings.
 */
export function lintRuns(ctx: ScanContext, text: string): boolean {
  if (LINT_CMD.test(text)) return true;
  const { jvm, dotnet } = ctx.manifests.stacks;
  if (jvm?.lintPlugins.length && JVM_BUILD_CMD.test(text)) return true;
  return (
    !!dotnet &&
    dotnet.warningsAsErrors &&
    (dotnet.analyzers.length > 0 || dotnet.diagnosticSeverity) &&
    DOTNET_BUILD_CMD.test(text)
  );
}

/** Text of git hooks managers (pre-commit, husky, lefthook) that enforce checks locally. */
export async function hookText(ctx: ScanContext): Promise<string> {
  const paths = [
    ".pre-commit-config.yaml",
    "lefthook.yml",
    "lefthook.yaml",
    ".lefthook.yml",
    ...ctx.files.list("/.husky/*"),
  ].filter((p) => ctx.files.exists(p));
  let text = "";
  for (const p of paths) text += `${(await ctx.read(p)) ?? ""}\n`;
  const lintStaged = ctx.manifests.rootPackage ? ((await ctx.read("package.json")) ?? "") : "";
  if (/"(lint-staged|simple-git-hooks|husky)"/.test(lintStaged)) text += lintStaged;
  return text;
}

export function toolsInUse(ctx: ScanContext): AiTool[] {
  return ctx.facts.tools.map((t) => t.tool);
}

export function usesTool(ctx: ScanContext, tool: AiTool): boolean {
  return ctx.facts.tools.some((t) => t.tool === tool);
}

/** AI tool config files present in the repo (tool inventory, excluding pure ignore files). */
export function aiConfigFiles(ctx: ScanContext): string[] {
  return [...new Set(ctx.facts.tools.flatMap((t) => t.files))].sort();
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A number in both report languages: `6,5` / `6.5`, `2 400` / `2,400` (up to `digits` decimals). */
export function num(n: number, digits = 1): Bilingual {
  const f = (locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  return { fr: f("fr-FR"), en: f("en-US") };
}

/** An open-source signal from `openSourceSignals` (English in scan.json), in both report languages. */
export function ossReason(reason: string): Bilingual {
  const lib = /^LICENSE \+ (npm|python) package \((.+)\)$/.exec(reason);
  if (lib)
    return {
      fr: `LICENSE + paquet ${lib[1] === "npm" ? "npm" : "Python"} (${lib[2]})`,
      en: reason,
    };
  const authors = /^(\d+) authors in 90 days, (\d+) with a single commit$/.exec(reason);
  if (authors)
    return { fr: `${authors[1]} auteurs en 90 j, dont ${authors[2]} avec un seul commit`, en: reason };
  return { fr: reason, en: reason };
}

/**
 * Category F does not apply to an open-source repo scanned without `--team-size`: its contributors are
 * not the company's developers, so neither the TND exposure nor spend controls mean anything.
 */
export function costSkipped(ctx: ScanContext): Bilingual | null {
  const oss = ctx.facts.team.openSource;
  if (!oss) return null;
  const why = ossReason(oss.reasons[0] ?? "");
  return t(
    `Dépôt open source (${why.fr}) : contributeurs ≠ salariés. Passer --team-size N pour estimer`,
    `Open-source repo (${why.en}): contributors are not staff. Pass --team-size N to estimate`,
  );
}
