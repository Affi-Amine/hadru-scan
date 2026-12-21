import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { inProjects, TEST_FILE } from "../util.js";

const NODE_FRAMEWORKS = [
  "vitest",
  "jest",
  "mocha",
  "ava",
  "@playwright/test",
  "cypress",
  "uvu",
  "tap",
  "node:test",
  "jasmine",
  "karma",
];

/** Next.js App/Pages Router and SvelteKit route files: `app/test/page.tsx` is a page named "test". */
const ROUTE_FILE =
  /(^|\/)(app|pages)\/(.*\/)?(page|layout|route|loading|error)\.[cm]?[jt]sx?$|(^|\/)\+(page|layout|server|page\.server)\.[cm]?[jt]s$|\+page\.svelte$/;
/(^|\/)(page|layout|route|loading|error|\+page|\+layout|\+server|\+page\.server)\.[cm]?[jt]sx?$|\+page\.svelte$/;

export const a1: ScanCheck = {
  id: "A1",
  category: "verification",
  risk: "critical",
  title: t("Framework de test et fichiers de test", "Test framework and test files"),
  rule: rule("E20"),
  async run(ctx) {
    if (!ctx.facts.sourceFiles.length)
      return notApplicable(t("Pas de code source détecté", "No source code found"));
    const m = ctx.manifests;
    const frameworks: string[] = [];
    for (const p of m.nodePackages)
      for (const f of NODE_FRAMEWORKS) if (p.deps.includes(f)) frameworks.push(f);
    if (m.nodePackages.some((p) => /node --test/.test(Object.values(p.scripts).join(" "))))
      frameworks.push("node:test");
    if (
      /\bpytest\b/.test(m.pythonText) ||
      inProjects(ctx, "pytest.ini").length ||
      inProjects(ctx, "conftest.py").length
    )
      frameworks.push("pytest");
    // ExUnit ships with Elixir: a mix project with `*_test.exs` files has it.
    if (m.ecosystems.includes("elixir") && ctx.files.all.some((p) => p.endsWith("_test.exs")))
      frameworks.push("exunit");
    if (m.ecosystems.includes("go")) frameworks.push("go test");
    if (m.ecosystems.includes("rust")) frameworks.push("cargo test");
    // JUnit/TestNG/Kotest (Maven/Gradle), xUnit/NUnit/MSTest (.NET), PHPUnit/Pest (Composer).
    const { jvm, dotnet, php } = m.stacks;
    frameworks.push(
      ...(jvm?.testFrameworks ?? []),
      ...(dotnet?.testFrameworks ?? []),
      ...(php?.testFrameworks ?? []),
    );
    // A Next.js / SvelteKit route named `test` (`app/test/page.tsx`) is a page, not a test.
    const tests = ctx.files.all.filter(
      (p) => TEST_FILE.test(p) && !p.includes("node_modules/") && !ROUTE_FILE.test(p),
    );
    const pkgDirs = m.workspace?.packageDirs.length ? m.workspace.packageDirs : [""];
    const covered = pkgDirs.filter((d) => tests.some((p) => d === "" || p.startsWith(`${d}/`)));
    const share = covered.length / pkgDirs.length;
    const evidence = [
      { metric: { name: "test files", value: tests.length } },
      { metric: { name: "packages with tests", value: covered.length } },
      ...[...new Set(frameworks)].sort().map((f) => ({ note: `framework: ${f}` })),
    ];
    if (frameworks.length && tests.length && share >= 0.5)
      return scored(10, {
        evidence,
        summary: t(`${tests.length} fichiers de test`, `${tests.length} test files`),
      });
    if (frameworks.length || tests.length)
      return scored(5, {
        evidence,
        summary: !frameworks.length
          ? t(
              `${tests.length} fichier(s) de test, aucun framework de test déclaré`,
              `${tests.length} test file(s), no test framework declared`,
            )
          : !tests.length
            ? t("Framework de test déclaré, aucun fichier de test", "Test framework declared, no test files")
            : t(
                `Tests présents dans ${covered.length}/${pkgDirs.length} paquets`,
                `Tests in ${covered.length}/${pkgDirs.length} packages`,
              ),
      });
    return scored(0, { evidence, summary: t("Aucun test trouvé", "No tests found") });
  },
};
