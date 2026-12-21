import { rule } from "../../rules.js";
import { type ScanCheck, type ScanContext, scored, t } from "../../types.js";
import { ciText, hookText, inProjects, lintRuns, projectPackages } from "../util.js";

const LINT_CONFIGS = [
  "biome.json",
  "biome.jsonc",
  ".eslintrc",
  ".eslintrc.*",
  "eslint.config.*",
  ".prettierrc",
  ".prettierrc.*",
  "prettier.config.*",
  "ruff.toml",
  ".ruff.toml",
  ".flake8",
  ".pylintrc",
  ".golangci.yml",
  ".golangci.yaml",
  "rustfmt.toml",
  ".rustfmt.toml",
  "clippy.toml",
  ".rubocop.yml",
  ".editorconfig",
  "checkstyle.xml",
  ".stylelintrc*",
  "deno.json",
  "deno.jsonc",
  ".oxlintrc.json",
  "oxlintrc.json",
  "dprint.json",
  ".dprint.json",
  ".dprint.jsonc",
  "black.toml",
  ".standard.json",
  ".xo-config*",
  "detekt.yml",
  "detekt.yaml",
  "config/detekt/detekt.yml",
  "pmd.xml",
  "pmd-ruleset.xml",
  "spotbugs-exclude.xml",
  ".globalconfig",
  "stylecop.json",
  ".php-cs-fixer.php",
  ".php-cs-fixer.dist.php",
  "pint.json",
  "phpcs.xml",
  "phpcs.xml.dist",
  ".phpcs.xml",
  ".phpcs.xml.dist",
  "mago.toml",
  "ecs.php",
  ".formatter.exs",
  ".credo.exs",
];

/** Linters and formatters we recognise inside a script, Makefile target or CI step. */
export const KNOWN_LINTER =
  /\b(eslint|biome|prettier|oxlint|oxfmt|dprint|vp (?:lint|fmt|check)|vite-plus|deno (?:lint|fmt)|ruff|black|flake8|pylint|isort|golangci-lint|gofmt|go vet|staticcheck|rubocop|standard|xo|stylelint|clippy|rustfmt|cargo fmt|ktlint|spotless|checkstyle|php-cs-fixer|phpcs|pint|mago|ecs|pmd|spotbugs|detekt|dotnet format|ng lint|next lint|pre-commit|mix (?:format|credo))\b/;
const LINT_DEPS =
  /^(eslint|angular-eslint|@angular-eslint\/[\w-]+|typescript-eslint|@biomejs\/biome|prettier|oxlint|oxfmt|dprint|vite-plus|standard|xo|stylelint|ruff|black|flake8)$/;
const SCRIPT_NAME = /^(lint|format|fmt|check|style)(:[\w-]+)?$/;

/**
 * Lint/format entry points: package.json scripts, Makefile/justfile targets, pyproject/tox envs.
 * Each comes with its command when we can read it, so the tool behind it can be recognised.
 */
function lintScripts(ctx: ScanContext): { where: string; cmd: string }[] {
  const out: { where: string; cmd: string }[] = [];
  for (const pkg of projectPackages(ctx))
    for (const [name, cmd] of Object.entries(pkg.scripts))
      if (SCRIPT_NAME.test(name))
        out.push({ where: `${pkg.dir ? `${pkg.dir}/` : ""}package.json#${name}`, cmd });
  for (const [list, file] of [
    [ctx.manifests.makeTargets, "Makefile"],
    [ctx.manifests.justRecipes, "justfile"],
  ] as const)
    for (const target of list)
      if (SCRIPT_NAME.test(target)) out.push({ where: `${file}:${target}`, cmd: "" });
  for (const [name, cmd] of Object.entries(ctx.manifests.stacks.php?.scripts ?? {}))
    if (SCRIPT_NAME.test(name) || /^(cs|cs:check|pint|phpcs)$/.test(name))
      out.push({ where: `composer.json#${name}`, cmd });
  // pyproject (hatch/pdm/poe scripts) and tox envs named lint/style/format.
  for (const m of ctx.manifests.pythonText.matchAll(
    /^\s*(?:\[testenv:)?(lint|style|format|fmt)\]?\s*(?:=\s*["']?([^"'\n]*))?$/gm,
  ))
    out.push({ where: `pyproject/tox:${m[1]}`, cmd: m[2] ?? "" });
  return out;
}

export const a5: ScanCheck = {
  id: "A5",
  category: "verification",
  risk: "medium",
  title: t(
    "Linter et formateur, appliqués en CI ou pre-commit",
    "Linter and formatter, enforced in CI or pre-commit",
  ),
  rule: rule("E3"),
  async run(ctx) {
    const configs = LINT_CONFIGS.flatMap((g) => inProjects(ctx, g)).filter(
      (p) => !p.endsWith(".editorconfig"),
    );
    const pyLint = /\[tool\.(ruff|black|pylint|flake8|isort)\]|^\[flake8\]/m.test(ctx.manifests.pythonText);
    // Each lint dependency with the package.json that declares it (`frontend/package.json` in a monorepo).
    const pkgLintAt = projectPackages(ctx).flatMap((p) =>
      p.deps
        .filter((d) => LINT_DEPS.test(d))
        .map((d) => ({ path: p.dir ? `${p.dir}/package.json` : "package.json", note: d })),
    );
    const pkgLint = [...new Set(pkgLintAt.map((x) => x.note))];
    // Elixir: `mix format` ships with the language (`.formatter.exs`); Credo is the linter.
    const mixLint = /:credo\b/.test(ctx.manifests.mixText) ? ["credo"] : [];
    const builtin = ctx.manifests.ecosystems.some((e) => e === "go" || e === "rust");
    // Build-integrated linters: Checkstyle/Spotless/PMD… in pom.xml/build.gradle, Roslyn analyzers and
    // `.editorconfig` code-style rules for .NET, PHP-CS-Fixer/Pint/PHPCS/Mago in composer.json.
    const { jvm, dotnet, php } = ctx.manifests.stacks;
    const stackLint = [
      ...(jvm?.lintPlugins.map((p) => ({ path: jvm.buildFiles[0] ?? "pom.xml", note: p })) ?? []),
      ...(dotnet?.analyzers.map((a) => ({ path: "Directory.Build.props", note: a })) ?? []),
      ...(dotnet?.editorconfigRules
        ? [{ path: ".editorconfig", note: "dotnet/csharp code-style rules" }]
        : []),
      ...(php?.lintTools.map((x) => ({ path: "composer.json", note: x })) ?? []),
    ];
    const scripts = lintScripts(ctx);
    const knownScripts = scripts.filter((s) => KNOWN_LINTER.test(s.cmd));
    const known =
      configs.length > 0 ||
      pyLint ||
      pkgLint.length > 0 ||
      builtin ||
      knownScripts.length > 0 ||
      stackLint.length > 0 ||
      mixLint.length > 0;
    const hooks = await hookText(ctx);
    const enforced = lintRuns(ctx, ciText(ctx)) || lintRuns(ctx, hooks) || /lint-staged/.test(hooks);
    const evidence = [
      ...stackLint.slice(0, 3),
      ...configs.slice(0, 3).map((path) => ({ path })),
      ...pkgLintAt.filter((x, i, all) => all.findIndex((y) => y.note === x.note) === i).slice(0, 2),
      ...mixLint.map((d) => ({ path: "mix.exs", note: d })),
      ...(known ? knownScripts : scripts)
        .slice(0, 2)
        .map((s) => ({ note: `${s.where}: ${s.cmd}`.slice(0, 80) })),
    ];
    if (known && enforced)
      return scored(10, { evidence, summary: t("Configuré et appliqué", "Configured and enforced") });
    if (known)
      return scored(5, {
        evidence,
        summary: t("Configuré, mais rien ne l'applique", "Configured, but nothing enforces it"),
      });
    // A lint/format script whose tool we do not recognise: evidence of intent, partial credit.
    if (scripts.length)
      return scored(5, {
        evidence,
        confidence: "inferred",
        summary: t(
          "Script lint/format présent, outil non reconnu",
          "Lint/format script present, tool not recognised",
        ),
      });
    return scored(0, { summary: t("Aucun linter configuré", "No linter configured") });
  },
};
