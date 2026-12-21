import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { inProjects } from "../util.js";

const COVERAGE_FILES = [
  "codecov.yml",
  ".codecov.yml",
  ".nycrc",
  ".nycrc.json",
  ".nycrc.yml",
  ".coveragerc",
  "jest.config.*",
  "vitest.config.*",
  "vite.config.*",
  "karma.conf.*",
  "angular.json",
  ".runsettings",
  "coverlet.runsettings",
];

export const a7: ScanCheck = {
  id: "A7",
  category: "verification",
  risk: "low",
  title: t("Couverture de tests configurée", "Coverage configured"),
  rule: rule("E22"),
  async run(ctx) {
    if (!ctx.facts.sourceFiles.length)
      return notApplicable(t("Pas de code source détecté", "No source code found"));
    for (const g of COVERAGE_FILES) {
      for (const path of inProjects(ctx, g)) {
        const text = (await ctx.read(path)) ?? "";
        const hit = path.endsWith("angular.json")
          ? /"codeCoverage"\s*:\s*true/.test(text)
          : /codecov|nycrc|coveragerc/.test(path) || /coverage/i.test(text);
        if (hit)
          return scored(10, {
            evidence: [{ path }],
            summary: t("Couverture configurée", "Coverage configured"),
          });
      }
    }
    const scripts = ctx.manifests.nodePackages.flatMap((p) => Object.values(p.scripts)).join("\n");
    const { jvm, dotnet, php } = ctx.manifests.stacks;
    // JaCoCo/Kover (Maven/Gradle), coverlet or Microsoft code coverage (.NET), PHPUnit `<coverage>`/--coverage.
    const stack: { path?: string; note: string }[] = [
      ...(jvm?.coverage.map((c) => ({ path: jvm.buildFiles[0], note: c })) ?? []),
      ...(dotnet?.coverage.map((c) => ({ note: c })) ?? []),
      ...(php?.coverage ? [{ path: "composer.json/phpunit.xml", note: "phpunit coverage" }] : []),
    ];
    // Elixir: ExCoveralls or `test_coverage:` in mix.exs.
    if (/excoveralls|test_coverage:/.test(ctx.manifests.mixText))
      stack.push({ path: "mix.exs", note: "elixir test coverage" });
    if (stack.length)
      return scored(10, { evidence: stack, summary: t("Couverture configurée", "Coverage configured") });
    if (
      /--coverage|--code-coverage|\bc8\b|\bnyc\b/.test(scripts) ||
      /pytest-cov|\[tool\.coverage/.test(ctx.manifests.pythonText) ||
      /-coverprofile|cover\b|--collect[:\s]+["']?XPlat Code Coverage|--coverage\b|--code-coverage/.test(
        ctx.facts.workflows.map((w) => w.runText).join("\n"),
      )
    )
      return scored(10, { summary: t("Couverture configurée", "Coverage configured") });
    return scored(0, { summary: t("Pas de mesure de couverture", "No coverage measurement") });
  },
};
