import { rule } from "../../rules.js";
import { type ScanCheck, scored, t } from "../../types.js";
import { inProjects } from "../util.js";

const CONTAINER = [
  "/.devcontainer/devcontainer.json",
  "/.devcontainer.json",
  "/.devcontainer/*/devcontainer.json",
  "/Dockerfile",
  "/docker-compose.yml",
  "/docker-compose.yaml",
  "/compose.yml",
  "/compose.yaml",
  "/.github/workflows/copilot-setup-steps.yml",
  "/flake.nix",
  "/docker-compose.*.yml",
  "/compose.*.yml",
  "/src/main/docker/*.yml",
];
const PINS = [
  "/.tool-versions",
  "/.nvmrc",
  "/.node-version",
  "/.python-version",
  "/rust-toolchain",
  "/rust-toolchain.toml",
  "/.mise.toml",
  "/mise.toml",
  "/.sdkmanrc",
  "/global.json",
];

export const a8: ScanCheck = {
  id: "A8",
  category: "verification",
  risk: "medium",
  title: t("Environnement reproductible pour l'agent", "Reproducible agent environment"),
  rule: rule("E21"),
  async run(ctx) {
    // Root, then each sub-project / workspace package (`api/Dockerfile`, `mobile/.nvmrc`).
    const container = [...new Set(CONTAINER.flatMap((g) => inProjects(ctx, g.slice(1))))];
    const pins = [...new Set(PINS.flatMap((g) => inProjects(ctx, g.slice(1))))];
    const pmPinned = !!ctx.manifests.rootPackage?.packageManager;
    const goPinned = ctx.files.exists("go.mod") && /^go \d/m.test((await ctx.read("go.mod")) ?? "");
    const { jvm, dotnet, php } = ctx.manifests.stacks;
    // A committed Maven/Gradle wrapper pins the build tool version, like `packageManager` does for pnpm.
    const wrapper = jvm?.wrapper ? [jvm.wrapper] : [];
    const pinned =
      pins.length > 0 ||
      goPinned ||
      wrapper.length > 0 ||
      (pmPinned && !!ctx.manifests.rootPackage?.engines.node);
    // Each ecosystem needs its own lock. Maven and NuGet resolve exact versions deterministically, so
    // without version ranges / floating versions the manifest is the lock; Gradle the same without `+`.
    const unlocked: string[] = [];
    const nodeLock = ctx.files.all.some((p) =>
      /(^|\/)(pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/.test(p),
    );
    if (ctx.manifests.nodePackages.some((p) => p.deps.length) && !nodeLock) unlocked.push("npm");
    if (php && !ctx.files.exists("composer.lock")) unlocked.push("composer");
    if (jvm?.dynamicVersions && !ctx.files.list("gradle.lockfile").length) unlocked.push(jvm.tool);
    if (dotnet?.floating && !ctx.files.list("packages.lock.json").length) unlocked.push("nuget");
    const exact = [
      ...(jvm && !jvm.dynamicVersions ? [`${jvm.tool}: exact versions`] : []),
      ...(dotnet && !dotnet.floating ? ["nuget: exact versions"] : []),
    ];
    const lock = (ctx.manifests.lockfiles.length > 0 || exact.length > 0) && unlocked.length === 0;
    // Exact Maven/NuGet versions stand in for a lockfile: deterministic, but no hash pins the artifacts.
    const assumptions = lock
      ? [
          ...(jvm && !jvm.dynamicVersions && !ctx.files.list("gradle.lockfile").length
            ? [
                t(
                  `versions ${jvm.tool === "maven" ? "Maven" : "Gradle"} exactes supposées équivaloir à un lockfile`,
                  `exact ${jvm.tool === "maven" ? "Maven" : "Gradle"} versions assumed to work as a lockfile`,
                ),
              ]
            : []),
          ...(dotnet && !dotnet.floating && !ctx.files.list("packages.lock.json").length
            ? [
                t(
                  "versions NuGet exactes supposées équivaloir à un lockfile",
                  "exact NuGet versions assumed to work as a lockfile",
                ),
              ]
            : []),
        ]
      : [];
    const evidence = [
      ...[...container, ...pins, ...wrapper, ...ctx.manifests.lockfiles].map((path) => ({ path })),
      ...exact.map((note) => ({ note })),
      ...unlocked.map((e) => ({ note: `${e}: no lockfile` })),
    ];
    if (container.length && pinned && lock)
      return scored(10, {
        evidence,
        assumptions,
        summary: t("Conteneur, versions figées, lockfile", "Container, pinned versions, lockfile"),
      });
    if (lock && (pinned || container.length))
      return scored(5, {
        evidence,
        assumptions,
        summary: pinned
          ? t("Lockfile et versions figées, sans conteneur", "Lockfile and pinned versions, no container")
          : t(
              "Conteneur et lockfile, versions d'outils non figées",
              "Container and lockfile, tool versions not pinned",
            ),
      });
    return scored(0, {
      evidence,
      summary: lock
        ? t("Lockfile, mais versions d'outils non figées", "Lockfile, but tool versions not pinned")
        : unlocked.length
          ? t(`Pas de lockfile pour ${unlocked.join(", ")}`, `No lockfile for ${unlocked.join(", ")}`)
          : t("Pas de lockfile", "No lockfile"),
    });
  },
};
