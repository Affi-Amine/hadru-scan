import { RULE_PACK, rule } from "../../rules.js";
import { notApplicable, type ScanCheck, type ScanContext, scored, t } from "../../types.js";
import { ciText } from "../util.js";

/**
 * Bundled, dated end-of-life table (endoflife.date: nodejs/python read 2026-10-28; eclipse-temurin, dotnet,
 * php and angular read 2026-10-29 from https://endoflife.date/api/<product>.json). Compared with the rule-pack date,
 * not "now", so the same commit always gets the same score. Refresh with the rule pack.
 */
const EOL: Record<Runtime, Record<string, string>> = {
  node: {
    "14": "2023-04-30",
    "16": "2023-09-11",
    "18": "2025-04-30",
    "20": "2026-04-30",
    "22": "2027-04-30",
    "24": "2028-04-30",
  },
  python: {
    "3.7": "2023-06-27",
    "3.8": "2024-10-07",
    "3.9": "2025-10-31",
    "3.10": "2026-10-31",
    "3.11": "2027-10-31",
    "3.12": "2028-10-31",
    "3.13": "2029-10-31",
  },
  // Eclipse Temurin (the default OpenJDK build): non-LTS releases end after 6 months.
  java: {
    "8": "2030-12-31",
    "11": "2027-10-31",
    "16": "2021-09-30",
    "17": "2027-10-31",
    "18": "2022-09-30",
    "19": "2023-03-31",
    "20": "2023-09-19",
    "21": "2029-12-31",
    "22": "2024-09-17",
    "23": "2025-03-18",
    "24": "2025-09-22",
    "25": "2031-09-30",
    "26": "2026-09-22",
    "27": "2027-03-23",
  },
  dotnet: {
    "3.1": "2022-12-13",
    "5": "2022-05-10",
    "6": "2024-11-12",
    "7": "2024-05-14",
    "8": "2026-11-10",
    "9": "2026-11-10",
    "10": "2028-11-14",
  },
  php: {
    "7.4": "2022-11-28",
    "8.0": "2023-11-26",
    "8.1": "2025-12-31",
    "8.2": "2026-12-31",
    "8.3": "2027-12-31",
    "8.4": "2028-12-31",
    "8.5": "2029-12-31",
  },
  // A framework, not a runtime, but agents trained on old APIs suffer the same way (E23).
  angular: {
    "15": "2024-05-18",
    "16": "2024-11-08",
    "17": "2025-05-15",
    "18": "2025-11-21",
    "19": "2026-05-19",
    "20": "2026-11-28",
    "21": "2027-06-30",
    "22": "2028-06-30",
  },
};
// [opinion] "EOL within 6 months" counts as a warning: docs/research/scan-scorecard.md §2.3 B7.
const WARN_DAYS = 183;

type Runtime = "node" | "python" | "java" | "dotnet" | "php" | "angular";
interface Declared {
  runtime: Runtime;
  version: string;
  path: string;
}

function major(runtime: Runtime, spec: string): string | null {
  const m = spec.match(runtime === "python" ? /(3\.\d+)/ : /(\d+)/);
  return m?.[1] ?? null;
}

/**
 * Versions the Java, .NET, PHP and Angular builds target: Maven/Gradle Java level, the oldest
 * `TargetFramework`, `config.platform.php` (else `require.php`), `@angular/core` in the root package.json.
 */
function stackVersions(ctx: ScanContext): Declared[] {
  const out: Declared[] = [];
  const { jvm, dotnet, php } = ctx.manifests.stacks;
  if (jvm?.java) out.push({ runtime: "java", version: jvm.java.version, path: jvm.java.path });
  if (dotnet?.framework) {
    const v = dotnet.framework.version;
    out.push({
      runtime: "dotnet",
      version: v === "3.1" ? v : (v.split(".")[0] as string),
      path: dotnet.framework.path,
    });
  }
  if (php?.php) out.push({ runtime: "php", version: php.php.version, path: php.php.path });
  const ng = ctx.manifests.rootPackage?.deps.includes("@angular/core");
  if (ng && !ctx.manifests.library) out.push({ runtime: "angular", version: "", path: "package.json" });
  return out;
}

const cmpVersion = (a: string, b: string) => {
  const [a1 = 0, a2 = 0] = a.split(".").map(Number);
  const [b1 = 0, b2 = 0] = b.split(".").map(Number);
  return a1 - b1 || a2 - b2;
};

/**
 * Runtime versions CI actually runs: `node-version: [18, 20]`, `python: '3.13'`, `cimg/node:22.14`,
 * CircleCI `node…-version` parameters with a `default`. `lts/*` is always a supported version.
 * Returns the newest, the one a team would use day to day.
 */
export function ciVersion(text: string, runtime: Runtime): string | null {
  const found: string[] = [];
  const word = runtime === "node" ? /node/i : /python|\bpy\d/i;
  const lines = text.split("\n");
  for (const [i, raw] of lines.entries()) {
    if (!word.test(raw)) continue;
    const line = raw.replace(/@v?[\d.]+/g, "").replace(/\$\{\{.*?\}\}/g, "");
    if (runtime === "node") {
      if (/lts\/\*/.test(line)) found.push("lts");
      for (const m of line.matchAll(/(?<![\w.-])(\d{1,2})(?:\.\d+){0,2}(?![\w])/g))
        if (Number(m[1]) >= 10 && Number(m[1]) <= 40) found.push(m[1] as string);
      // CircleCI pipeline parameter: `active-node-version:` then `default: '22.14'` a line or two below.
      if (/^\s*[\w-]*node[\w-]*:\s*$/i.test(raw))
        for (const next of lines.slice(i + 1, i + 4)) {
          const d = next.match(/^\s*default:\s*['"]?(\d{1,2})/);
          if (d?.[1]) found.push(d[1]);
        }
    } else for (const m of line.matchAll(/(?<![\d.])(3\.\d{1,2})(?![\d])/g)) found.push(m[1] as string);
  }
  if (found.includes("lts")) return "lts";
  return found.sort(cmpVersion).pop() ?? null;
}

/** `.tool-versions` (asdf/mise): `nodejs 24.1.0`, `python 3.12.4`. */
function toolVersions(text: string, runtime: Runtime): string | null {
  const name = runtime === "node" ? /^\s*(?:nodejs|node)\s+(\S+)/m : /^\s*python\s+(\S+)/m;
  const v = text.match(name)?.[1];
  return v ? major(runtime, v) : null;
}

/**
 * Version files the team runs locally: `.nvmrc`, `.node-version`, `.python-version`, `.tool-versions`, at
 * the root and in each sub-project / workspace package (`mobile/.nvmrc`). One entry per runtime and folder.
 */
async function pinned(ctx: ScanContext): Promise<Declared[]> {
  const found: Declared[] = [];
  for (const dir of ["", ...ctx.manifests.projectDirs]) {
    const pre = dir ? `${dir}/` : "";
    const at = async (f: string) => (ctx.files.exists(pre + f) ? ((await ctx.read(pre + f)) ?? "") : "");
    const tv = await at(".tool-versions");
    let node: Declared | null = null;
    for (const f of [".nvmrc", ".node-version"]) {
      const v: string | null = node ? null : major("node", await at(f));
      if (v) node = { runtime: "node", version: v, path: pre + f };
    }
    const tvNode = toolVersions(tv, "node");
    if (!node && tvNode) node = { runtime: "node", version: tvNode, path: `${pre}.tool-versions` };
    if (node) found.push(node);
    const py = major("python", await at(".python-version"));
    const tvPy = toolVersions(tv, "python");
    if (py) found.push({ runtime: "python", version: py, path: `${pre}.python-version` });
    else if (tvPy) found.push({ runtime: "python", version: tvPy, path: `${pre}.tool-versions` });
  }
  return found;
}

async function angularSpec(ctx: ScanContext): Promise<string | null> {
  try {
    const json = JSON.parse((await ctx.read("package.json")) ?? "{}");
    return json.dependencies?.["@angular/core"] ?? json.devDependencies?.["@angular/core"] ?? null;
  } catch {
    return null;
  }
}

export const b7: ScanCheck = {
  id: "B7",
  category: "legibility",
  risk: "low",
  title: t("Versions d'exécution maintenues", "Runtime versions not end-of-life"),
  rule: rule("E23"),
  async run(ctx) {
    const found = await pinned(ctx);
    const lib = ctx.manifests.library;
    const has = (r: Runtime) => found.some((f) => f.runtime === r);
    if (lib) {
      // A library's `engines` / `requires-python` is the oldest version it supports, not the one the
      // team runs. Judge by version files and the newest version CI tests on.
      for (const runtime of ["node", "python"] as const) {
        const v = has(runtime) ? null : ciVersion(ciText(ctx), runtime);
        if (v) found.push({ runtime, version: v, path: "CI (newest tested)" });
      }
      if (!found.length)
        return notApplicable(
          t(
            "Bibliothèque : la version minimale (`engines`, `requires-python`) n'est pas celle utilisée",
            "Library: the minimum version (`engines`, `requires-python`) is not the runtime in use",
          ),
          [{ path: lib.path, note: lib.reason }],
        );
    } else {
      const engines = ctx.manifests.rootPackage?.engines.node;
      if (!has("node") && engines) {
        const v = major("node", engines);
        if (v) found.push({ runtime: "node", version: v, path: "package.json" });
      }
      // PEP 621 `requires-python`, setuptools `python_requires`, Poetry `python = ">3.11,<3.12"`.
      const req = ctx.manifests.pythonText.match(
        /(?:requires-python|python_requires|^python)\s*=\s*["'][^"']*?(3\.\d+)/m,
      )?.[1];
      if (!has("python") && req) found.push({ runtime: "python", version: req, path: "pyproject.toml" });
    }
    for (const d of stackVersions(ctx)) {
      if (d.runtime === "angular") {
        const spec = await angularSpec(ctx);
        const v = spec ? major("angular", spec) : null;
        if (v) found.push({ ...d, version: v });
      } else found.push(d);
    }
    if (!found.length) return notApplicable(t("Aucune version déclarée", "No runtime version declared"));

    const ref = new Date(RULE_PACK.date).getTime();
    let worst = 10;
    const evidence = found.map((f) => {
      const table = EOL[f.runtime];
      // Older than every row of the table (Java 7, PHP 5.6, Node 12…): long past end of life.
      const oldest = Object.keys(table).sort(cmpVersion)[0] ?? "0";
      const eol = table[f.version] ?? (cmpVersion(f.version, oldest) < 0 ? table[oldest] : undefined);
      const days = eol ? (new Date(eol).getTime() - ref) / 86_400_000 : Number.POSITIVE_INFINITY;
      if (days <= 0) worst = 0;
      else if (days <= WARN_DAYS) worst = Math.min(worst, 5);
      return { path: f.path, note: `${f.runtime} ${f.version}${eol ? ` (EOL ${eol})` : ""}` };
    });
    const summary =
      worst === 0
        ? t("Version en fin de vie déclarée", "End-of-life runtime declared")
        : worst === 5
          ? t("Fin de vie dans moins de 6 mois", "End of life within 6 months")
          : t("Versions maintenues", "Supported versions");
    return scored(worst, { evidence, summary });
  },
};
