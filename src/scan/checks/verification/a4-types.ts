import { posix } from "node:path";
import { TYPECHECK_CMD } from "../../detectors/ci.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, type ScanContext, scored, t } from "../../types.js";
import { ciText, hookText, inProjects } from "../util.js";

const COMPILED = new Set(["Go", "Rust", "Java", "Kotlin", "Scala", "C#", "Swift", "Dart", "C", "C++"]);

type TsVerdict = "strict" | "loose" | "unset" | "solution";
type Reader = (p: string) => Promise<string | null>;

/** Benchmark, example and fixture projects do not say how the product code is checked. */
export const NON_PRODUCT_DIR =
  /(^|\/)(benchmarks?|bench|examples?|samples?|fixtures?|__fixtures__|testdata|demos?|playground)\//;

interface TsConfig {
  extends?: unknown;
  compilerOptions?: { strict?: boolean };
  files?: unknown[];
  references?: { path?: unknown }[];
}

/** tsconfig files are JSONC: comments and trailing commas are stripped before parsing. */
async function readTsConfig(read: Reader, path: string): Promise<TsConfig | "unparsable" | null> {
  const text = await read(path);
  if (!text) return null;
  const clean = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[}\]])/g, "$1");
  try {
    return JSON.parse(clean) as TsConfig;
  } catch {
    return "unparsable";
  }
}

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");

/** A reference or relative `extends` target: a file, or a directory holding tsconfig.json. */
function resolveTsPath(from: string, target: string, files: ScanContext["files"]): string {
  const p = posix.normalize(dirOf(from) + target).replace(/\/$/, "");
  if (p.endsWith(".json")) return p;
  return files.exists(`${p}.json`) && !files.isDir(p) ? `${p}.json` : `${p}/tsconfig.json`;
}

const isSolution = (j: TsConfig) =>
  !j.extends && !j.compilerOptions && Array.isArray(j.files) && j.files.length === 0;

/**
 * Follows `extends` (string or array; later entries win). Package presets cannot be read offline,
 * so only their name counts (`@tsconfig/strictest`).
 */
async function tsStrict(ctx: ScanContext, path: string, depth = 0): Promise<TsVerdict> {
  const json = await readTsConfig(ctx.read, path);
  if (!json || depth > 5) return "unset";
  if (json === "unparsable") {
    const text = (await ctx.read(path)) ?? "";
    return /"strict"\s*:\s*true/.test(text) ? "strict" : "unset";
  }
  if (json.compilerOptions?.strict === true) return "strict";
  if (json.compilerOptions?.strict === false) return "loose";
  if (isSolution(json)) return "solution";
  const exts = (Array.isArray(json.extends) ? json.extends : [json.extends]).filter(
    (e): e is string => typeof e === "string",
  );
  for (const ext of exts.reverse()) {
    const v = ext.startsWith(".")
      ? await tsStrict(ctx, resolveTsPath(path, ext, ctx.files), depth + 1)
      : /strict/i.test(ext)
        ? "strict"
        : "unset";
    if (v === "strict" || v === "loose") return v;
  }
  return "unset";
}

/**
 * The configs that compile the product: the root tsconfig.json, or the projects it references when it
 * is a solution file; else root `tsconfig.*.json`; else package-level tsconfig.json files.
 * Benchmark, example and fixture folders are ignored throughout.
 */
async function mainConfigs(ctx: ScanContext): Promise<string[]> {
  const keep = (p: string) => !p.includes("node_modules/") && !NON_PRODUCT_DIR.test(p);
  const expand = async (path: string, depth: number): Promise<string[]> => {
    const json = await readTsConfig(ctx.read, path);
    if (!json || json === "unparsable" || !isSolution(json) || depth > 2) return json ? [path] : [];
    const refs = (json.references ?? [])
      .map((r) => r?.path)
      .filter((r): r is string => typeof r === "string")
      .map((r) => resolveTsPath(path, r, ctx.files))
      .filter(keep);
    return (await Promise.all(refs.map((r) => expand(r, depth + 1)))).flat();
  };
  const fromRoot = ctx.files.exists("tsconfig.json") ? await expand("tsconfig.json", 0) : [];
  if (fromRoot.length) return fromRoot;
  const rootLevel = ctx.files.list("/tsconfig.*.json");
  if (rootLevel.length) return rootLevel;
  return ctx.files.list("tsconfig.json").filter(keep).slice(0, 200);
}

/** Strict when every main config resolves to `strict: true` through its `extends` chain. */
async function repoStrict(
  ctx: ScanContext,
): Promise<{ strict: boolean; checked: string[]; loose: string[] }> {
  const checked = await mainConfigs(ctx);
  const loose: string[] = [];
  let strict = 0;
  for (const p of checked) {
    const v = await tsStrict(ctx, p);
    if (v === "strict") strict += 1;
    else if (v !== "solution") loose.push(p);
  }
  return { strict: strict > 0 && loose.length === 0, checked, loose };
}

const STRICT_FAMILY =
  /"(strictNullChecks|noImplicitAny|strictFunctionTypes|strictBindCallApply|noImplicitThis)"\s*:\s*true/;

/**
 * Partial credit: a main config enables some strict-family flags, or another product tsconfig
 * (e.g. `packages/tsconfig.build.json` in NestJS) sets `strict: true`.
 */
async function partlyStrict(ctx: ScanContext, mainPaths: string[]): Promise<boolean> {
  for (const p of mainPaths) if (STRICT_FAMILY.test((await ctx.read(p)) ?? "")) return true;
  const others = ctx.files
    .list("tsconfig*.json")
    .filter((p) => !p.includes("node_modules/") && !NON_PRODUCT_DIR.test(p) && !mainPaths.includes(p))
    .slice(0, 200);
  for (const p of others) if ((await tsStrict(ctx, p)) === "strict") return true;
  return false;
}

/** A language family is judged when it holds at least this share of source files. */
const MAJOR_SHARE = 0.1;
const WEB = new Set(["TypeScript", "JavaScript", "Vue", "Svelte"]);
type Family = "web" | "python" | "php" | "elixir" | "compiled";
const familyOf = (lang: string): Family | null =>
  WEB.has(lang)
    ? "web"
    : lang === "Python"
      ? "python"
      : lang === "PHP"
        ? "php"
        : lang === "Elixir"
          ? "elixir"
          : COMPILED.has(lang)
            ? "compiled"
            : null;

/**
 * Families that make up the product: ≥ 10 % of source files (eShop's 6 Playwright `.ts` files next to 547
 * C# files do not decide the score). Untyped JavaScript beside another family counts only if it is the
 * largest one (static `wwwroot/js` or docs assets are not the product).
 */
function majorFamilies(languages: Record<string, number>): Family[] {
  const sizes = new Map<Family, number>();
  for (const [lang, n] of Object.entries(languages)) {
    const f = familyOf(lang);
    if (f) sizes.set(f, (sizes.get(f) ?? 0) + n);
  }
  const total = [...sizes.values()].reduce((a, b) => a + b, 0);
  const sorted = [...sizes].sort((a, b) => b[1] - a[1]);
  const typedWeb = (languages.TypeScript ?? 0) > 0;
  const major = sorted
    .filter(([f, n], i) => n / total >= MAJOR_SHARE && (f !== "web" || typedWeb || i === 0))
    .map(([f]) => f);
  return major.length ? major : sorted.slice(0, 1).map(([f]) => f);
}

type Verdict = {
  score: number;
  summary: ReturnType<typeof t>;
  evidence?: { path?: string; note?: string }[];
};

async function webVerdict(ctx: ScanContext, enforced: boolean): Promise<Verdict> {
  if (!ctx.facts.languages.TypeScript)
    return { score: 0, summary: t("JavaScript sans typage", "Untyped JavaScript") };
  const { strict, checked, loose } = await repoStrict(ctx);
  const evidence = strict
    ? checked.slice(0, 3).map((path) => ({ path, note: "strict: true" }))
    : loose.slice(0, 5).map((path) => ({ path, note: "strict not set" }));
  if (strict) {
    // Angular checks templates only with `strictTemplates` (angular.dev/tools/cli/template-typecheck).
    const angular =
      ctx.files.exists("angular.json") ||
      ctx.manifests.nodePackages.some((p) => p.deps.includes("@angular/core"));
    let looseTemplates = false;
    if (angular) {
      const texts = await Promise.all([...new Set(["tsconfig.json", ...checked])].map((p) => ctx.read(p)));
      looseTemplates = !texts.some((x) => /"strictTemplates"\s*:\s*true/.test(x ?? ""));
      if (looseTemplates)
        evidence.push({
          // The config that was read: the root one, else the project's (`frontend/tsconfig.json`).
          path: ctx.files.exists("tsconfig.json") ? "tsconfig.json" : (checked[0] ?? "tsconfig.json"),
          note: "angularCompilerOptions.strictTemplates not set",
        });
    }
    const minus = looseTemplates ? 3 : 0;
    const tail = looseTemplates
      ? [", templates Angular non stricts", ", Angular templates not strict"]
      : ["", ""];
    return enforced
      ? {
          score: 10 - minus,
          evidence,
          summary: t(
            `TypeScript strict, vérifié en CI${tail[0]}`,
            `Strict TypeScript, checked in CI${tail[1]}`,
          ),
        }
      : {
          score: 5 - minus,
          evidence,
          summary: t(
            `TypeScript strict, pas vérifié en CI${tail[0]}`,
            `Strict TypeScript, not checked in CI${tail[1]}`,
          ),
        };
  }
  if (await partlyStrict(ctx, checked))
    return {
      score: 3,
      evidence,
      summary: t(
        "TypeScript partiellement strict (options strictes isolées ou config de build seulement)",
        "Partly strict TypeScript (some strict flags, or only the build config is strict)",
      ),
    };
  return { score: 0, evidence, summary: t("TypeScript sans `strict`", "TypeScript without `strict`") };
}

function pythonVerdict(ctx: ScanContext): Verdict {
  const cfg =
    ["mypy.ini", ".mypy.ini", "pyrightconfig.json"].some((f) => inProjects(ctx, f).length > 0) ||
    /\[tool\.(mypy|pyright)\]|\[mypy\]/.test(ctx.manifests.pythonText);
  if (cfg && /\b(mypy|pyright)\b/.test(ciText(ctx)))
    return { score: 10, summary: t("mypy/pyright en CI", "mypy/pyright in CI") };
  if (cfg)
    return {
      score: 5,
      summary: t("mypy/pyright configuré, pas en CI", "mypy/pyright configured, not in CI"),
    };
  return { score: 0, summary: t("Python sans vérification de types", "Python without a type checker") };
}

/**
 * Elixir is dynamically typed; the compiler's type warnings (1.17+) catch little. Dialyzer (via
 * `dialyxir`) is the checker teams run, so Elixir is judged like Python with mypy.
 */
function elixirVerdict(ctx: ScanContext, text: string): Verdict {
  if (!/:dialyxir\b/.test(ctx.manifests.mixText))
    return { score: 0, summary: t("Elixir sans Dialyzer", "Elixir without Dialyzer") };
  const evidence = [{ path: "mix.exs", note: "dialyxir" }];
  if (/\bmix dialyzer\b|\bdialyzer\b/.test(text))
    return { score: 10, evidence, summary: t("Dialyzer en CI", "Dialyzer in CI") };
  return {
    score: 5,
    evidence,
    summary: t("Dialyzer configuré, pas en CI", "Dialyzer configured, not in CI"),
  };
}

// [opinion] PHPStan ≥ 5 (of 0–10) or Psalm ≤ 4 (of 1–8) checks argument and return types: "strict enough".
const PHPSTAN_MIN = 5;
const PSALM_MAX = 4;

function phpVerdict(ctx: ScanContext, enforced: boolean): Verdict {
  const php = ctx.manifests.stacks.php;
  const a = php?.analysers ?? [];
  const larastan = php?.deps.includes("larastan/larastan") || php?.deps.includes("nunomaduro/larastan");
  if (!a.length && !php?.deps.some((d) => /^(phpstan\/phpstan|vimeo\/psalm)$/.test(d)) && !larastan)
    return {
      score: 0,
      summary: t("PHP sans analyse statique (PHPStan/Psalm)", "PHP without static analysis (PHPStan/Psalm)"),
    };
  const evidence = a.map((x) => ({ path: x.path, note: `${x.tool} level ${x.level ?? "?"}` }));
  const strong = a.some((x) =>
    x.level === null ? true : x.tool === "phpstan" ? x.level >= PHPSTAN_MIN : x.level <= PSALM_MAX,
  );
  if (enforced && strong)
    return { score: 10, evidence, summary: t("PHPStan/Psalm en CI", "PHPStan/Psalm in CI") };
  if (enforced)
    return {
      score: 5,
      evidence,
      summary: t("PHPStan/Psalm en CI, niveau bas", "PHPStan/Psalm in CI, low level"),
    };
  return {
    score: 5,
    evidence,
    summary: t("PHPStan/Psalm configuré, pas en CI", "PHPStan/Psalm configured, not in CI"),
  };
}

export const a4: ScanCheck = {
  id: "A4",
  category: "verification",
  risk: "medium",
  title: t("Typage vérifié", "Type checking enforced"),
  rule: rule("E19"),
  async run(ctx) {
    const langs = Object.keys(ctx.facts.languages);
    if (!langs.length) return notApplicable(t("Pas de code source détecté", "No source code found"));
    const families = majorFamilies(ctx.facts.languages);
    if (!families.length) return notApplicable(t("Langage non couvert", "Language not covered"));
    const text = `${ciText(ctx)}\n${await hookText(ctx)}`;
    const enforced = TYPECHECK_CMD.test(text);
    const verdicts: Verdict[] = [];
    for (const f of families) {
      if (f === "web") verdicts.push(await webVerdict(ctx, enforced));
      else if (f === "python") verdicts.push(pythonVerdict(ctx));
      else if (f === "elixir") verdicts.push(elixirVerdict(ctx, text));
      else if (f === "php")
        verdicts.push(
          phpVerdict(ctx, /\b(phpstan|psalm)\b|composer (run(-script)? )?(analy[sz]e|stan)\b/.test(text)),
        );
      else verdicts.push({ score: 10, summary: t("Langage typé compilé", "Compiled typed language") });
    }
    // The weakest family decides: an agent editing that part gets no type feedback.
    const worst = verdicts.reduce((a, b) => (b.score < a.score ? b : a));
    const evidence = [
      ...(families.length > 1 ? [{ note: `families: ${families.join(", ")}` }] : []),
      ...verdicts.flatMap((v) => v.evidence ?? []),
    ];
    return scored(worst.score, { evidence, summary: worst.summary });
  },
};
