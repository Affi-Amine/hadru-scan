import { dirname, posix } from "node:path";
import { parse as parseYaml } from "yaml";
import type { FileIndex } from "./files.js";
import { globToRegExp } from "./glob.js";
import { detectStacks, type StackFacts, stackCommands } from "./stacks.js";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";
export type Ecosystem = "node" | "python" | "go" | "rust" | "java" | "dotnet" | "ruby" | "php" | "elixir";

export interface NodePackage {
  /** Repo-relative directory, "" for the root. */
  dir: string;
  scripts: Record<string, string>;
  /** `config` (string values only), read by scripts as `$npm_package_config_<key>`. */
  config: Record<string, string>;
  deps: string[];
  engines: { node?: string };
  packageManager?: string;
  workspaces: string[];
  /** `"private": true`. */
  private: boolean;
  /** Looks published: not private, and declares an entry point or a file list (`exports`, `types`, …). */
  publishable: boolean;
}

export interface ProjectCommands {
  install?: string;
  test?: string;
  build?: string;
  lint?: string;
  typecheck?: string;
}

export interface DetectedManifests {
  /** Every package.json outside node_modules; the root one first when present. */
  nodePackages: NodePackage[];
  rootPackage: NodePackage | null;
  /** Targets of the root Makefile. */
  makeTargets: string[];
  /** Recipes of the root justfile. */
  justRecipes: string[];
  /** Targets of every Makefile in the repo (root and sub-folders): what `cd x && make y` can reach. */
  allMakeTargets: string[];
  /** Recipes of every justfile in the repo. */
  allJustRecipes: string[];
  /** `%` pattern rules of every Makefile, as regular expressions (`test-py-%` → /^test-py-.+$/). */
  makePatterns: string[];
  /**
   * Make targets can't be listed from the files alone: a Makefile includes others or builds target names
   * from variables, or the Makefile is generated (autotools, CMake, Meson).
   */
  makeOpen: boolean;
  /** A justfile pulls in modules or imports: its recipe list is incomplete. */
  justOpen: boolean;
  lockfiles: string[];
  packageManager: PackageManager | null;
  ecosystems: Ecosystem[];
  /** Workspace / monorepo tool and its package directories; null for a single-package repo. */
  workspace: { tool: string; packageDirs: string[] } | null;
  /**
   * Sub-projects of a repo without a workspace tool: top-most folders (depth ≤ 2) with their own
   * manifest, e.g. `api/` (pyproject) + `ui/` (package.json), or an app in `mobile/` under a bare root.
   * Their configs, lockfiles and commands count like the root's. Empty when a workspace tool is declared.
   */
  subProjects: string[];
  /**
   * Where per-project configs, lockfiles and commands are looked for besides the root: the sub-projects,
   * else the workspace packages (capped at 60).
   */
  projectDirs: string[];
  /** Concatenated Python manifests (pyproject, setup.cfg, requirements*.txt), root and sub-projects. */
  pythonText: string;
  /** Concatenated `mix.exs` files (root, sub-projects, umbrella/workspace apps), for Elixir greps. */
  mixText: string;
  commands: ProjectCommands;
  /**
   * The repo ships a library: a publishable package.json (root first, then workspace packages), or a
   * pyproject with `[project]` and `[build-system]`. Its `engines` / `requires-python` is a support floor.
   */
  library: { path: string; reason: string } | null;
  /** Maven/Gradle, .NET and Composer build facts. */
  stacks: StackFacts;
}

type Reader = (path: string) => Promise<string | null>;

const LOCKFILES: Record<string, PackageManager | null> = {
  "pnpm-lock.yaml": "pnpm",
  "package-lock.json": "npm",
  "npm-shrinkwrap.json": "npm",
  "yarn.lock": "yarn",
  "bun.lockb": "bun",
  "bun.lock": "bun",
  "poetry.lock": null,
  "uv.lock": null,
  "Pipfile.lock": null,
  "Cargo.lock": null,
  "go.sum": null,
  "Gemfile.lock": null,
  "composer.lock": null,
  "gradle.lockfile": null,
  "mix.lock": null,
};

const PROJECT_MANIFEST =
  /^(package\.json|pyproject\.toml|setup\.py|requirements\.txt|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|composer\.json|mix\.exs|Gemfile)$/;
/** Folders that hold tooling, docs, samples or experiments, not a product sub-project. */
const AUX_DIR =
  /^([._].*|examples?|samples?|fixtures?|tests?|testdata|e2e|benchmarks?|bench|docs?|website|demos?|playground|scripts?|tools|research|prototypes?|vendor|third_party|node_modules|assets|static|public|templates?|deps|_build)$/i;

/**
 * Top-most folders (depth ≤ 2) with their own manifest, outside tooling/docs/sample folders. A repo
 * with `api/pyproject.toml` and `ui/package.json` but no workspace file is still a monorepo.
 */
export function findSubProjects(files: FileIndex): string[] {
  const dirs = new Set<string>();
  for (const p of files.all) {
    const parts = p.split("/");
    if (parts.length < 2 || parts.length > 3 || !PROJECT_MANIFEST.test(parts[parts.length - 1] as string))
      continue;
    const dir = parts.slice(0, -1);
    if (dir.some((seg) => AUX_DIR.test(seg))) continue;
    dirs.add(dir.join("/"));
  }
  const sorted = [...dirs].sort();
  return sorted.filter((d) => !sorted.some((o) => o !== d && d.startsWith(`${o}/`)));
}

const PY_MANIFESTS = ["pyproject.toml", "setup.cfg", "setup.py", "tox.ini"];

/** The script npm writes by default; it is not a test command. */
const NPM_DEFAULT_TEST = /no test specified/;

function asRecord(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === "string")) as Record<
    string,
    string
  >;
}

async function readNodePackage(read: Reader, path: string): Promise<NodePackage | null> {
  const text = await read(path);
  if (!text) return null;
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const ws = json.workspaces;
  const workspaces = Array.isArray(ws)
    ? ws.filter((x): x is string => typeof x === "string")
    : Array.isArray((ws as { packages?: unknown })?.packages)
      ? ((ws as { packages: unknown[] }).packages.filter((x) => typeof x === "string") as string[])
      : [];
  return {
    dir: dirname(path) === "." ? "" : dirname(path),
    scripts: asRecord(json.scripts),
    config: asRecord(json.config),
    deps: [
      ...Object.keys(asRecord(json.dependencies)),
      ...Object.keys(asRecord(json.devDependencies)),
      ...Object.keys(asRecord(json.peerDependencies)),
    ].sort(),
    engines: asRecord(json.engines),
    packageManager: typeof json.packageManager === "string" ? json.packageManager : undefined,
    workspaces,
    private: json.private === true,
    publishable: json.private !== true && typeof json.name === "string" && hasEntryPoint(json),
  };
}

/**
 * `main: "index.js"` alone is what `npm init` writes in apps too, so it does not count; `exports`,
 * `module`, `types`, `files`, `bin` or `publishConfig` do.
 */
function hasEntryPoint(json: Record<string, unknown>): boolean {
  if (["exports", "module", "types", "typings", "files", "bin", "publishConfig"].some((k) => k in json))
    return true;
  return typeof json.main === "string" && json.main.replace(/^\.\//, "") !== "index.js";
}

/** Folders whose Makefiles describe someone else's code, not this repo's commands. */
const SUB_BUILD_SKIP = /^(node_modules|vendor|third_party|third-party|external|deps|\.git)$/;

function makeTargets(text: string): string[] {
  const out = new Set<string>();
  // `lint lint_diff lint_package:` defines three targets; `.PHONY: a b` declares targets too.
  for (const m of text.matchAll(/^([A-Za-z0-9_.-]+(?:[ \t]+[A-Za-z0-9_.-]+)*)[ \t]*:(?!=)/gm)) {
    const names = (m[1] as string).split(/\s+/);
    if (names[0] === ".PHONY") {
      for (const n of m.input
        .slice((m.index ?? 0) + m[0].length)
        .split("\n")[0]
        ?.split(/\s+/) ?? [])
        if (/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(n)) out.add(n);
      continue;
    }
    for (const n of names) if (!n.startsWith(".")) out.add(n);
  }
  return [...out].sort();
}

function justRecipes(text: string): string[] {
  const out = new Set<string>();
  // Parameters may have defaults (`test coverage='' html='':`); `x := y` is an assignment.
  for (const m of text.matchAll(/^@?([A-Za-z0-9_-]+)(?:\s+[^:\n]*)?:(?!=)/gm)) out.add(m[1] as string);
  return [...out].sort();
}

export function runScript(pm: PackageManager, script: string): string {
  if (script === "test") return pm === "bun" ? "bun run test" : `${pm} test`;
  return pm === "npm" || pm === "bun" ? `${pm} run ${script}` : `${pm} ${script}`;
}

function nodeCommands(pkg: NodePackage, pm: PackageManager): ProjectCommands {
  const s = pkg.scripts;
  const pick = (...names: string[]) => names.find((n) => s[n] !== undefined);
  const test = s.test !== undefined && !NPM_DEFAULT_TEST.test(s.test) ? "test" : pick("test:unit", "tests");
  const lint = pick("lint", "check", "lint:check", "format:check");
  const typecheck = pick("typecheck", "type-check", "tsc", "types");
  const build = pick("build", "compile");
  return {
    install: pm === "npm" ? "npm ci" : `${pm} install`,
    test: test ? runScript(pm, test) : undefined,
    lint: lint ? runScript(pm, lint) : undefined,
    typecheck: typecheck ? runScript(pm, typecheck) : undefined,
    build: build ? runScript(pm, build) : undefined,
  };
}

export async function detectManifests(files: FileIndex, read: Reader): Promise<DetectedManifests> {
  const pkgPaths = files.list("package.json").filter((p) => !p.includes("node_modules/"));
  const nodePackages: NodePackage[] = [];
  for (const p of pkgPaths) {
    const pkg = await readNodePackage(read, p);
    if (pkg) nodePackages.push(pkg);
  }
  nodePackages.sort((a, b) => (a.dir === "" ? -1 : b.dir === "" ? 1 : a.dir.localeCompare(b.dir)));
  const rootPackage = nodePackages.find((p) => p.dir === "") ?? null;

  const lockfiles = Object.keys(LOCKFILES).filter((f) => files.exists(f));
  let packageManager: PackageManager | null = null;
  const pmField = rootPackage?.packageManager?.split("@")[0];
  if (pmField === "pnpm" || pmField === "npm" || pmField === "yarn" || pmField === "bun")
    packageManager = pmField;
  else packageManager = lockfiles.map((l) => LOCKFILES[l]).find((x): x is PackageManager => !!x) ?? null;
  if (!packageManager && rootPackage) packageManager = "npm";

  const makefile = files.exists("Makefile")
    ? await read("Makefile")
    : files.exists("makefile")
      ? await read("makefile")
      : null;
  const justfile = files.exists("justfile")
    ? await read("justfile")
    : files.exists("Justfile")
      ? await read("Justfile")
      : null;

  const buildFileTexts = async (names: string[]) => {
    const paths = names
      .flatMap((n) => files.list(n))
      .filter((p) => !p.split("/").some((seg) => SUB_BUILD_SKIP.test(seg)))
      .slice(0, 200);
    const out: string[] = [];
    for (const p of paths) out.push((await read(p)) ?? "");
    return out;
  };
  // Sub-folder Makefiles/justfiles: context files often say "cd libs/x, then make test".
  const subBuildFiles = async (names: string[], parse: (t: string) => string[], root: string[]) => {
    const out = new Set(root);
    const paths = names
      .flatMap((n) => files.list(n))
      .filter((p) => p.includes("/") && !p.split("/").some((seg) => SUB_BUILD_SKIP.test(seg)))
      .slice(0, 200);
    for (const p of paths) for (const t of parse((await read(p)) ?? "")) out.add(t);
    return [...out].sort();
  };

  const pyFilesIn = (dir: string) => {
    const pre = dir ? `${dir}/` : "";
    return [...PY_MANIFESTS.map((f) => pre + f), ...files.list(`/${pre}requirements*.txt`)].filter((f) =>
      files.exists(f),
    );
  };
  const pyFiles = pyFilesIn("");
  const readAll = async (paths: string[]) => {
    let text = "";
    for (const f of paths) text += `${(await read(f)) ?? ""}\n`;
    return text;
  };
  const rootPythonText = await readAll(pyFiles);

  const ecosystems = new Set<Ecosystem>();
  if (nodePackages.length) ecosystems.add("node");
  if (pyFiles.length || files.list("*.py").length) ecosystems.add("python");
  if (files.list("mix.exs").length) ecosystems.add("elixir");
  if (files.list("go.mod").length) ecosystems.add("go");
  if (files.list("Cargo.toml").length) ecosystems.add("rust");
  if (files.list("pom.xml").length || files.list("build.gradle*").length) ecosystems.add("java");
  const stacks = await detectStacks(files, read);
  if (stacks.dotnet) ecosystems.add("dotnet");
  if (files.exists("Gemfile")) ecosystems.add("ruby");
  if (files.exists("composer.json")) ecosystems.add("php");

  // Workspaces
  let workspace: DetectedManifests["workspace"] = null;
  let wsGlobs: string[] = rootPackage?.workspaces ?? [];
  let tool = wsGlobs.length ? `${packageManager ?? "npm"} workspaces` : "";
  if (files.exists("pnpm-workspace.yaml")) {
    try {
      const y = parseYaml((await read("pnpm-workspace.yaml")) ?? "") as { packages?: unknown };
      if (Array.isArray(y?.packages)) wsGlobs = y.packages.filter((x): x is string => typeof x === "string");
      tool = "pnpm workspaces";
    } catch {
      // unreadable yaml: treat as no workspace
    }
  }
  if (!tool) {
    for (const [f, t] of [
      ["nx.json", "nx"],
      ["turbo.json", "turbo"],
      ["lerna.json", "lerna"],
      ["go.work", "go workspaces"],
    ] as const)
      if (files.exists(f)) tool = t;
  }
  const subManifests = [
    "package.json",
    "go.mod",
    "Cargo.toml",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "pyproject.toml",
    "mix.exs",
  ];
  const nestedDirs = [
    ...new Set(
      files.all
        .filter(
          (p) => p.includes("/") && subManifests.includes(posix.basename(p)) && !p.includes("node_modules/"),
        )
        .map((p) => posix.dirname(p)),
    ),
  ].sort();
  if (tool) {
    // `apps/*` names the packages themselves, not every folder below them (`apps/web/assets`).
    const globs = wsGlobs.filter((g) => !g.startsWith("!")).map((g) => g.replace(/^\.\/|\/$/g, ""));
    const depthOk = (g: string, d: string) => g.includes("**") || g.split("/").length === d.split("/").length;
    const packageDirs = globs.length
      ? nestedDirs.filter((d) => globs.some((g) => depthOk(g, d) && globToRegExp(`/${g}`).test(d)))
      : nestedDirs;
    workspace = { tool, packageDirs };
  } else if (
    nestedDirs.length >= 2 &&
    (files.exists("settings.gradle") || files.exists("settings.gradle.kts") || files.exists("pom.xml"))
  ) {
    workspace = { tool: "gradle/maven modules", packageDirs: nestedDirs };
  }
  // No workspace tool: folders with their own manifest are sub-projects (`api/` + `ui/`, `mobile/`).
  const subProjects = workspace ? [] : findSubProjects(files);
  if (subProjects.length >= 2) workspace = { tool: "folders", packageDirs: subProjects };
  const projectDirs = (subProjects.length ? subProjects : (workspace?.packageDirs ?? [])).slice(0, 60);
  let pythonText = rootPythonText;
  for (const d of projectDirs) pythonText += await readAll(pyFilesIn(d));
  for (const d of projectDirs)
    for (const l of Object.keys(LOCKFILES)) if (files.exists(`${d}/${l}`)) lockfiles.push(`${d}/${l}`);
  // Elixir: root mix.exs, sub-projects and umbrella/workspace apps (`apps/*/mix.exs`).
  const mixFiles = files
    .list("mix.exs")
    .filter((p) => p.split("/").length <= 3 && !p.split("/").some((seg) => AUX_DIR.test(seg)));
  const mixText = await readAll(mixFiles.slice(0, 60));

  // Commands: one per role, the first ecosystem that provides it wins.
  const commands: ProjectCommands = {};
  const fill = (c: ProjectCommands) => {
    for (const k of ["install", "test", "build", "lint", "typecheck"] as const)
      if (!commands[k] && c[k]) commands[k] = c[k];
  };
  const mk = makefile ? makeTargets(makefile) : [];
  const jr = justfile ? justRecipes(justfile) : [];
  const allMk = await subBuildFiles(["Makefile", "makefile", "GNUmakefile"], makeTargets, mk);
  const allJr = await subBuildFiles(["justfile", "Justfile", ".justfile"], justRecipes, jr);
  const mkTexts = await buildFileTexts(["Makefile", "makefile", "GNUmakefile"]);
  const jTexts = await buildFileTexts(["justfile", "Justfile", ".justfile"]);
  const makePatterns = [
    ...new Set(
      mkTexts.flatMap((t) =>
        [...t.matchAll(/^([A-Za-z0-9_.%-]*%[A-Za-z0-9_.%-]*)\s*:(?!=)/gm)].map(
          (m) => `^${(m[1] as string).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".+")}$`,
        ),
      ),
    ),
  ];
  const generatedMake = ["configure.ac", "configure.in", "Makefile.am", "CMakeLists.txt", "meson.build"].some(
    (f) => files.exists(f),
  );
  const makeOpen =
    generatedMake ||
    mkTexts.some((t) => /^\s*-?s?include\s/m.test(t) || /^[^\t#\n:=]*\$[({][^\n]*:(?!=)/m.test(t));
  const justOpen = jTexts.some((t) => /^(mod|import)\s/m.test(t));
  if (rootPackage && packageManager) fill(nodeCommands(rootPackage, packageManager));
  for (const [list, prefix] of [
    [mk, "make"],
    [jr, "just"],
  ] as const) {
    fill({
      test: list.includes("test") ? `${prefix} test` : undefined,
      build: list.includes("build") ? `${prefix} build` : undefined,
      lint: list.includes("lint") ? `${prefix} lint` : undefined,
    });
  }
  if (ecosystems.has("go")) fill({ test: "go test ./...", build: "go build ./...", lint: "go vet ./..." });
  if (ecosystems.has("rust")) fill({ test: "cargo test", build: "cargo build", lint: "cargo clippy" });
  const pyCommands = (text: string, dir: string): ProjectCommands => {
    const pre = dir ? `${dir}/` : "";
    return {
      test: /\bpytest\b/.test(text) || files.exists(`${pre}pytest.ini`) ? "pytest" : undefined,
      lint:
        /\bruff\b/.test(text) || files.exists(`${pre}ruff.toml`)
          ? "ruff check ."
          : /\bflake8\b/.test(text)
            ? "flake8"
            : undefined,
      typecheck: /\bmypy\b/.test(text) ? "mypy ." : undefined,
    };
  };
  const mixCommands = (text: string): ProjectCommands => ({
    test: "mix test",
    build: "mix compile",
    lint: /:credo\b/.test(text) ? "mix credo" : "mix format --check-formatted",
  });
  if (ecosystems.has("python")) fill(pyCommands(rootPythonText, ""));
  if (files.exists("mix.exs")) fill(mixCommands((await read("mix.exs")) ?? ""));
  // Maven/Gradle (wrapper first), dotnet, Composer. A JVM lint command exists only with a lint plugin.
  for (const c of stackCommands(stacks)) fill(c);
  // Then each sub-project or workspace package, run from its folder: `cd api && pytest`.
  for (const d of projectDirs) {
    const prefixed = (c: ProjectCommands): ProjectCommands =>
      Object.fromEntries(
        Object.entries(c)
          .filter(([, v]) => v)
          .map(([k, v]) => [k, `cd ${d} && ${v}`]),
      );
    const pkg = nodePackages.find((p) => p.dir === d);
    if (pkg) {
      const pm =
        (Object.keys(LOCKFILES).find((l) => LOCKFILES[l] && files.exists(`${d}/${l}`)) as
          | keyof typeof LOCKFILES
          | undefined) ?? "package-lock.json";
      fill(prefixed(nodeCommands(pkg, LOCKFILES[pm] ?? "npm")));
    }
    const py = await readAll(pyFilesIn(d));
    if (py || files.exists(`${d}/pytest.ini`)) fill(prefixed(pyCommands(py, d)));
    if (files.exists(`${d}/mix.exs`)) fill(prefixed(mixCommands((await read(`${d}/mix.exs`)) ?? "")));
  }

  let library: DetectedManifests["library"] = null;
  const published = rootPackage?.publishable
    ? rootPackage
    : // Folder sub-projects (`api/`, `cli/`) are parts of a product, not published workspace packages.
      workspace?.tool === "folders"
      ? undefined
      : nodePackages.find((p) => p.dir && p.publishable && workspace?.packageDirs.includes(p.dir));
  if (published)
    library = {
      path: published.dir ? `${published.dir}/package.json` : "package.json",
      reason: "npm package",
    };
  else if (files.exists("pyproject.toml")) {
    const py = (await read("pyproject.toml")) ?? "";
    if (/^\[project\]/m.test(py) && /^\[build-system\]/m.test(py))
      library = { path: "pyproject.toml", reason: "python package" };
  }

  return {
    nodePackages,
    rootPackage,
    library,
    makeTargets: mk,
    justRecipes: jr,
    allMakeTargets: allMk,
    allJustRecipes: allJr,
    makePatterns,
    makeOpen,
    justOpen,
    lockfiles,
    packageManager,
    ecosystems: [...ecosystems].sort(),
    workspace,
    subProjects,
    projectDirs,
    pythonText,
    mixText,
    commands,
    stacks,
  };
}
