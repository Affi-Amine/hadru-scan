import { posix } from "node:path";
import type { FileIndex } from "./files.js";

/**
 * Build facts for the JVM (Maven/Gradle), .NET and PHP (Composer) ecosystems, read once from their
 * manifests. Offline and regex-based: we never run Maven, MSBuild or Composer.
 * docs/research/scan-validation-2026-10-stacks.md explains each signal.
 */

type Reader = (path: string) => Promise<string | null>;

export interface VersionPin {
  version: string;
  path: string;
}

export interface JvmFacts {
  tool: "maven" | "gradle";
  /** `./mvnw` / `./gradlew` when the wrapper script is committed. */
  runner: string;
  /** Build files read (root first, then modules). */
  buildFiles: string[];
  text: string;
  /** Committed wrapper properties: they pin the Maven/Gradle version. */
  wrapper: string | null;
  lintPlugins: string[];
  coverage: string[];
  testFrameworks: string[];
  /** Version ranges (`[1.0,)`), `+` or `latest.*`: resolution is not reproducible without a lockfile. */
  dynamicVersions: boolean;
  /** Oldest Java version targeted by the build. */
  java: VersionPin | null;
}

export interface DotnetFacts {
  /** Root `.sln` / `.slnx`, if any. */
  solution: string | null;
  projects: string[];
  text: string;
  analyzers: string[];
  warningsAsErrors: boolean;
  /** `.editorconfig` with `dotnet_*` / `csharp_*` rules. */
  editorconfigRules: boolean;
  /** Analyzer rules raised to warning/error (`.editorconfig` / `.globalconfig`): the build reports them. */
  diagnosticSeverity: boolean;
  testFrameworks: string[];
  coverage: string[];
  /** Floating NuGet versions (`1.*`): resolution is not reproducible without packages.lock.json. */
  floating: boolean;
  /** Oldest `netX.Y` / `netcoreappX.Y` target. */
  framework: VersionPin | null;
}

export interface PhpFacts {
  deps: string[];
  scripts: Record<string, string>;
  lintTools: string[];
  /** Static analysers with their configured level (PHPStan 0–10, higher is stricter; Psalm 1–8, lower is stricter). */
  analysers: { tool: "phpstan" | "psalm"; level: number | null; path: string }[];
  testFrameworks: string[];
  coverage: boolean;
  php: VersionPin | null;
  artisan: boolean;
}

export interface StackFacts {
  jvm: JvmFacts | null;
  dotnet: DotnetFacts | null;
  php: PhpFacts | null;
}

/** Bounded reads: a big multi-module build still scans in seconds. */
const MAX_BUILD_FILES = 60;

const JVM_LINT: [string, RegExp][] = [
  ["checkstyle", /checkstyle/i],
  ["spotless", /spotless/i],
  ["pmd", /maven-pmd-plugin|id\s*\(?\s*["']pmd["']|\bpmd\s*\{/i],
  ["spotbugs", /spotbugs/i],
  ["ktlint", /ktlint/i],
  ["detekt", /detekt/i],
  ["spring-javaformat", /spring-javaformat/],
  ["error-prone", /error_?prone/i],
  ["google-java-format", /google-java-format|fmt-maven-plugin/i],
];

const majorJava = (v: string) => {
  const m = v.match(/^(?:1\.)?(\d{1,2})\b/);
  return m?.[1] && Number(m[1]) >= 5 ? m[1] : null;
};

/** Resolves `${java.version}` against `<properties>`. */
function javaVersions(text: string): string[] {
  const props = new Map<string, string>();
  for (const m of text.matchAll(/<([\w.-]+)>\s*([^<\s]+)\s*<\/\1>/g))
    props.set(m[1] as string, m[2] as string);
  const resolve = (v: string) => v.replace(/\$\{([\w.-]+)\}/, (_, k) => props.get(k) ?? "");
  const out: string[] = [];
  for (const tag of [
    "java.version",
    "maven.compiler.release",
    "maven.compiler.source",
    "maven.compiler.target",
    "release",
    "source",
  ])
    for (const m of text.matchAll(new RegExp(`<${tag.replace(/\./g, "\\.")}>\\s*([^<\\s]+)\\s*</`, "g")))
      out.push(resolve(m[1] as string));
  for (const re of [
    /JavaLanguageVersion\.of\(\s*["']?(\d+)/g,
    /jvmToolchain\(\s*(\d+)/g,
    /(?:source|target)Compatibility\s*=\s*(?:JavaVersion\.VERSION_)?["']?([\d._]+)/g,
  ])
    for (const m of text.matchAll(re)) out.push((m[1] as string).replace("_", "."));
  return out.map(majorJava).filter((v): v is string => !!v);
}

async function readJvm(files: FileIndex, read: Reader): Promise<JvmFacts | null> {
  const maven = files.exists("pom.xml");
  const gradle = ["build.gradle", "build.gradle.kts", "settings.gradle", "settings.gradle.kts"].some((f) =>
    files.exists(f),
  );
  if (!maven && !gradle) return null;
  const buildFiles = [
    ...["pom.xml", "build.gradle", "build.gradle.kts", "gradle/libs.versions.toml"].filter((f) =>
      files.exists(f),
    ),
    ...files
      .list("pom.xml")
      .concat(files.list("build.gradle"), files.list("build.gradle.kts"))
      .filter((p) => p.includes("/") && !p.includes("node_modules/"))
      .sort(),
  ].slice(0, MAX_BUILD_FILES);
  let text = "";
  for (const f of buildFiles) text += `${(await read(f)) ?? ""}\n`;
  const tool = maven ? "maven" : "gradle";
  const wrapperScript = maven ? "mvnw" : "gradlew";
  const runner = files.exists(wrapperScript) ? `./${wrapperScript}` : maven ? "mvn" : "gradle";
  const wrapper =
    [".mvn/wrapper/maven-wrapper.properties", "gradle/wrapper/gradle-wrapper.properties"].find((f) =>
      files.exists(f),
    ) ?? null;
  // Only the root build file names the product's Java level; modules usually inherit it.
  const rootText = buildFiles[0] ? ((await read(buildFiles[0])) ?? "") : "";
  const versions = javaVersions(rootText).length ? javaVersions(rootText) : javaVersions(text);
  const oldest = versions.sort((a, b) => Number(a) - Number(b))[0];
  return {
    tool,
    runner,
    buildFiles,
    text,
    wrapper,
    lintPlugins: JVM_LINT.filter(([, re]) => re.test(text)).map(([n]) => n),
    coverage: [/jacoco/i.test(text) && "jacoco", /kover/i.test(text) && "kover"].filter(
      (x): x is string => !!x,
    ),
    testFrameworks: [
      /junit|spring-boot-starter-test/i.test(text) && "junit",
      /testng/i.test(text) && "testng",
      /kotest/i.test(text) && "kotest",
      /spock/i.test(text) && "spock",
    ].filter((x): x is string => !!x),
    // Only dependency versions: maven-enforcer's `<version>[21,22)</version>` is a rule, not a range to resolve.
    dynamicVersions:
      [...text.matchAll(/<dependency>[\s\S]*?<\/dependency>/g)].some((m) => /<version>\s*[[(]/.test(m[0])) ||
      /:\+["']|["'][^"'\s]*\d\.\+["']|latest\.(release|integration)/.test(text),
    java: oldest ? { version: oldest, path: buildFiles[0] ?? "pom.xml" } : null,
  };
}

const DOTNET_PROJECT = /\.(csproj|fsproj|vbproj)$/;

async function readDotnet(files: FileIndex, read: Reader): Promise<DotnetFacts | null> {
  const projects = files.all.filter((p) => DOTNET_PROJECT.test(p) && !p.includes("node_modules/"));
  const solutions = files.all.filter((p) => /\.slnx?$/.test(p));
  if (!projects.length && !solutions.length) return null;
  const props = ["Directory.Build.props", "Directory.Build.targets", "Directory.Packages.props"].filter((f) =>
    files.exists(f),
  );
  let text = "";
  for (const f of [...props, ...projects].slice(0, MAX_BUILD_FILES)) text += `${(await read(f)) ?? ""}\n`;
  const editorconfig = files.exists(".editorconfig") ? ((await read(".editorconfig")) ?? "") : "";
  const tfms: VersionPin[] = [];
  for (const p of projects.slice(0, MAX_BUILD_FILES)) {
    const body = (await read(p)) ?? "";
    for (const m of body.matchAll(/<TargetFrameworks?>([^<]+)</g))
      for (const v of (m[1] as string).matchAll(/\bnet(?:coreapp)?(\d+\.\d+)/g))
        tfms.push({ version: (v[1] as string).replace(/\.0$/, ""), path: p });
  }
  tfms.sort((a, b) => Number.parseFloat(a.version) - Number.parseFloat(b.version));
  return {
    solution: solutions.filter((p) => !p.includes("/")).sort()[0] ?? null,
    projects,
    text,
    analyzers: [
      ["StyleCop.Analyzers", /StyleCop\.Analyzers/],
      ["Roslynator", /Roslynator/],
      ["SonarAnalyzer", /SonarAnalyzer/],
      ["Meziantou.Analyzer", /Meziantou\.Analyzer/],
      ["AnalysisLevel/Mode", /<Analysis(Level|Mode)>/],
      ["EnforceCodeStyleInBuild", /<EnforceCodeStyleInBuild>\s*true/i],
    ]
      .filter(([, re]) => (re as RegExp).test(text))
      .map(([n]) => n as string),
    warningsAsErrors: /<TreatWarningsAsErrors>\s*true/i.test(text),
    diagnosticSeverity:
      /^\s*dotnet_(analyzer_)?diagnostic[\w.-]*\.severity\s*=\s*(warning|error)/m.test(editorconfig) ||
      files.exists(".globalconfig"),
    editorconfigRules: /^\s*(dotnet_diagnostic|dotnet_style|csharp_style|dotnet_analyzer)/m.test(
      editorconfig,
    ),
    testFrameworks: [
      /xunit/i.test(text) && "xunit",
      /nunit/i.test(text) && "nunit",
      /mstest/i.test(text) && "mstest",
      /\bTUnit\b/.test(text) && "tunit",
    ].filter((x): x is string => !!x),
    coverage: [
      /coverlet/i.test(text) && "coverlet",
      /Microsoft\.Testing\.Extensions\.CodeCoverage|Microsoft\.CodeCoverage/.test(text) && "ms-codecoverage",
    ].filter((x): x is string => !!x),
    floating: /Version\s*=\s*"[^"]*\*/.test(text),
    framework: tfms[0] ?? null,
  };
}

const PHP_LINT: [string, RegExp, string[]][] = [
  ["php-cs-fixer", /^friendsofphp\/php-cs-fixer$/, [".php-cs-fixer.php", ".php-cs-fixer.dist.php"]],
  ["pint", /^laravel\/pint$/, ["pint.json"]],
  ["phpcs", /^squizlabs\/php_codesniffer$/, ["phpcs.xml", "phpcs.xml.dist", ".phpcs.xml", ".phpcs.xml.dist"]],
  ["mago", /^carthage-software\/mago$/, ["mago.toml"]],
  ["ecs", /^symplify\/easy-coding-standard$/, ["ecs.php"]],
];

const scriptText = (v: unknown): string | null =>
  typeof v === "string" ? v : Array.isArray(v) ? v.filter((x) => typeof x === "string").join(" && ") : null;

async function readPhp(files: FileIndex, read: Reader): Promise<PhpFacts | null> {
  if (!files.exists("composer.json")) return null;
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse((await read("composer.json")) ?? "{}");
  } catch {
    // unreadable composer.json: keep the defaults
  }
  const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
  const require = obj(json.require);
  const deps = [...Object.keys(require), ...Object.keys(obj(json["require-dev"]))].sort();
  const scripts: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(json.scripts))) {
    const s = scriptText(v);
    if (s !== null) scripts[k] = s;
  }
  const analysers: PhpFacts["analysers"] = [];
  for (const f of ["phpstan.neon", "phpstan.neon.dist", "phpstan.dist.neon"].filter((x) => files.exists(x))) {
    const level = ((await read(f)) ?? "").match(/^\s*level:\s*(\w+)/m)?.[1];
    analysers.push({ tool: "phpstan", level: level === "max" ? 10 : level ? Number(level) : null, path: f });
  }
  for (const f of ["psalm.xml", "psalm.xml.dist"].filter((x) => files.exists(x))) {
    const level = ((await read(f)) ?? "").match(/errorLevel="(\d)"/)?.[1];
    analysers.push({ tool: "psalm", level: level ? Number(level) : null, path: f });
  }
  const phpunit = ["phpunit.xml", "phpunit.xml.dist", "phpunit.dist.xml"].find((f) => files.exists(f));
  const platform = obj(obj(json.config).platform).php;
  const phpSpec =
    typeof platform === "string" ? platform : typeof require.php === "string" ? require.php : "";
  const phpVersion = phpSpec.match(/(\d+\.\d+)/)?.[1];
  const allScripts = Object.values(scripts).join("\n");
  return {
    deps,
    scripts,
    lintTools: PHP_LINT.filter(
      ([name, dep, cfgs]) =>
        deps.some((d) => dep.test(d)) ||
        cfgs.some((c) => files.exists(c)) ||
        new RegExp(`\\b${name}\\b`).test(allScripts),
    ).map(([n]) => n),
    analysers,
    testFrameworks: [
      (deps.includes("phpunit/phpunit") || !!phpunit) && "phpunit",
      deps.includes("pestphp/pest") && "pest",
    ].filter((x): x is string => !!x),
    coverage:
      /--coverage/.test(allScripts) || (phpunit ? /<coverage\b/.test((await read(phpunit)) ?? "") : false),
    php: phpVersion
      ? {
          version: phpVersion,
          path: typeof platform === "string" ? "composer.json#config.platform" : "composer.json",
        }
      : null,
    artisan: files.exists("artisan"),
  };
}

export async function detectStacks(files: FileIndex, read: Reader): Promise<StackFacts> {
  const [jvm, dotnet, php] = await Promise.all([
    readJvm(files, read),
    readDotnet(files, read),
    readPhp(files, read),
  ]);
  return { jvm, dotnet, php };
}

/** First composer script among `names`, as a command. */
function composerScript(php: PhpFacts, names: RegExp): string | undefined {
  const name = Object.keys(php.scripts).find((k) => names.test(k));
  return name ? `composer ${name}` : undefined;
}

export interface StackCommands {
  test?: string;
  build?: string;
  lint?: string;
  typecheck?: string;
}

/** One command per role for each stack; a stack's lint command exists only when a linter is configured. */
export function stackCommands(s: StackFacts): StackCommands[] {
  const out: StackCommands[] = [];
  if (s.jvm) {
    const r = s.jvm.runner;
    const lint = s.jvm.lintPlugins.length
      ? s.jvm.tool === "maven"
        ? `${r} verify`
        : `${r} check`
      : undefined;
    out.push(
      s.jvm.tool === "maven"
        ? { test: `${r} test`, build: `${r} package`, lint }
        : { test: `${r} test`, build: `${r} build`, lint },
    );
  }
  if (s.dotnet) {
    const target = s.dotnet.solution ? ` ${posix.basename(s.dotnet.solution)}` : "";
    const lint =
      s.dotnet.editorconfigRules || s.dotnet.analyzers.length
        ? `dotnet format${target} --verify-no-changes`
        : undefined;
    out.push({ test: `dotnet test${target}`, build: `dotnet build${target}`, lint });
  }
  if (s.php) {
    const p = s.php;
    const test =
      composerScript(p, /^test$/) ??
      (p.artisan && p.testFrameworks.length ? "php artisan test" : undefined) ??
      (p.testFrameworks.includes("pest")
        ? "vendor/bin/pest"
        : p.testFrameworks.length
          ? "vendor/bin/phpunit"
          : undefined);
    const lint =
      composerScript(p, /^(lint|cs|cs:check|check-style|style|format:check|pint|phpcs|fix:check)$/) ??
      (p.lintTools[0] ? `vendor/bin/${p.lintTools[0]}` : undefined);
    const typecheck =
      composerScript(p, /^(analy[sz]e|stan|phpstan|psalm|static-analysis)$/) ??
      (p.analysers[0] ? `vendor/bin/${p.analysers[0].tool}` : undefined);
    out.push({ test, lint, typecheck });
  }
  return out;
}
