import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { parse as parseYaml } from "yaml";
import { type FxRate, HxPolicy, type ScanAnswers, type ToolDetection } from "../core/index.js";
import { DEFAULT_FX, openSourceSignals, resolveTeamSize } from "./cost.js";
import { readWorkflows } from "./detectors/ci.js";
import { estTokens, findContextFiles, lineCount } from "./detectors/context-files.js";
import { readHistory } from "./detectors/history.js";
import { readMcp } from "./detectors/mcp.js";
import { TOOL_SIGNATURES } from "./detectors/tools.js";
import { buildFileIndex, readCapped } from "./files.js";
import { openGit } from "./git.js";
import { type GitleaksOption, gitleaksSecrets, mergeSecrets } from "./gitleaks.js";
import { detectManifests } from "./manifests.js";
import { findSecrets } from "./secrets.js";
import type { CommandRunner, ScanContext, ScanFacts } from "./types.js";

export const SOURCE_EXT: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".mts": "TypeScript",
  ".cts": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".vue": "Vue",
  ".svelte": "Svelte",
  ".py": "Python",
  ".go": "Go",
  ".rs": "Rust",
  ".java": "Java",
  ".kt": "Kotlin",
  ".scala": "Scala",
  ".cs": "C#",
  ".rb": "Ruby",
  ".php": "PHP",
  ".swift": "Swift",
  ".dart": "Dart",
  ".c": "C",
  ".h": "C",
  ".cpp": "C++",
  ".hpp": "C++",
  ".sql": "SQL",
  ".ex": "Elixir",
  ".exs": "Elixir",
};

/**
 * Generated, vendored or minified code that should not count as source: build output (`dist/`, `target/`,
 * `bin/`+`obj/`), vendored front-end libraries (`wwwroot/lib/`), database migrations (`migrations/`,
 * EF Core `Migrations/`), designer and source-generator files (`*.Designer.cs`, `*.g.cs`), schema dumps
 * written by `mix ecto.dump` / `rails db:schema:dump` (`structure.sql`, `schema.rb`).
 */
const NOT_SOURCE =
  /(^|\/)(dist|build|out|vendor|third_party|generated|gen|\.next|coverage|[Mm]igrations|wwwroot\/lib|node_modules|target|obj)\/|\.min\.[cm]?js$|\.d\.ts$|\.pb\.go$|_pb2\.py$|\.(Designer|g|g\.i|AssemblyInfo)\.cs$|ModelSnapshot\.cs$|(^|\/)(structure\.sql|schema\.rb)$/;

export interface ContextOptions {
  fx?: FxRate;
  exec?: boolean;
  machine?: boolean;
  now?: Date;
  runner?: CommandRunner;
  /** `--team-size`: headcount for the cost section, takes precedence over git authors. */
  teamSize?: number;
  /** `--answers`: what the repo cannot show, declared by the CTO. */
  answers?: ScanAnswers | null;
  /** `false` (`--no-gitleaks`) skips gitleaks; a path runs that binary; default: `gitleaks` on PATH. */
  gitleaks?: GitleaksOption;
}

const LICENSE_FILE = /^(LICEN[CS]E|COPYING)(\.[A-Za-z]+)?$/i;

async function readPolicy(root: string): Promise<{ policy: HxPolicy | null; error: string | null }> {
  let text: string;
  try {
    text = await readFile(join(root, ".hx", "policy.yaml"), "utf8");
  } catch {
    return { policy: null, error: null };
  }
  try {
    const r = HxPolicy.safeParse(parseYaml(text));
    if (r.success) return { policy: r.data, error: null };
    return { policy: null, error: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  } catch (err) {
    return { policy: null, error: (err as Error).message.split("\n")[0] ?? "invalid YAML" };
  }
}

export async function buildContext(root: string, opts: ContextOptions = {}): Promise<ScanContext> {
  const git = await openGit(root);
  const files = await buildFileIndex(root, git);
  const cache = new Map<string, Promise<string | null>>();
  const read = (path: string, maxBytes?: number) => {
    const key = `${path}\0${maxBytes ?? ""}`;
    let p = cache.get(key);
    if (!p) {
      p = readCapped(root, path, maxBytes);
      // Only small config/context reads are worth keeping in memory.
      if (!maxBytes || maxBytes <= 256 * 1024) cache.set(key, p);
    }
    return p;
  };
  const manifests = await detectManifests(files, read);
  const { policy, error: policyError } = await readPolicy(root);
  const [history, workflows, mcp] = await Promise.all([
    readHistory(git),
    readWorkflows(files, read, {
      npm: manifests.rootPackage?.scripts ?? {},
      composer: manifests.stacks.php?.scripts ?? {},
      npmConfig: manifests.rootPackage?.config ?? {},
    }),
    readMcp(files, read, new Set(manifests.nodePackages.flatMap((p) => p.deps))),
  ]);

  const contextFiles = [];
  for (const path of findContextFiles(files)) {
    const text = (await read(path)) ?? "";
    contextFiles.push({ path, text, lines: lineCount(text), estTokens: estTokens(text) });
  }

  const tools: ToolDetection[] = [];
  for (const sig of TOOL_SIGNATURES) {
    const matched = new Set<string>();
    for (const g of sig.files)
      for (const p of files.list(g)) if (!p.includes("node_modules/")) matched.add(p);
    const ciBots = workflows.filter((w) => sig.ciPatterns.some((re) => re.test(w.text))).map((w) => w.path);
    const marked = history.byTool[sig.tool] ?? 0;
    if (matched.size || ciBots.length || marked)
      tools.push({ tool: sig.tool, files: [...matched].sort(), ciBots, aiMarkedCommits90d: marked });
  }

  const languages: Record<string, number> = {};
  const sourceFiles: string[] = [];
  for (const p of files.all) {
    const lang = SOURCE_EXT[posix.extname(p).toLowerCase()];
    if (!lang || NOT_SOURCE.test(p)) continue;
    sourceFiles.push(p);
    languages[lang] = (languages[lang] ?? 0) + 1;
  }

  let claudeSettings: ScanFacts["claudeSettings"] = null;
  if (files.exists(".claude/settings.json")) {
    try {
      claudeSettings = {
        path: ".claude/settings.json",
        json: JSON.parse((await read(".claude/settings.json")) ?? ""),
      };
    } catch {
      claudeSettings = null;
    }
  }

  const oss = openSourceSignals({
    scope: policy?.scope ?? null,
    hasLicense: files.all.some((p) => LICENSE_FILE.test(p)),
    library: manifests.library,
    history: history.stats,
  });
  const team = resolveTeamSize(history.stats, opts.teamSize, oss, opts.answers?.teamSize);

  const readSecret = (p: string) => read(p, 512 * 1024);
  const allowlist = policy?.allowlist.secrets ?? [];
  const builtin = await findSecrets(files, readSecret, git, allowlist);
  const gl = await gitleaksSecrets(opts.gitleaks, root, files, readSecret, git, allowlist);
  const secrets = mergeSecrets(builtin, gl.findings);

  return {
    root,
    files,
    read,
    git,
    manifests,
    options: {
      exec: opts.exec ?? false,
      machine: opts.machine ?? false,
      now: opts.now ?? new Date(),
      fx: opts.fx ?? DEFAULT_FX,
      ...(opts.teamSize ? { teamSize: opts.teamSize } : {}),
    },
    runner: opts.runner,
    facts: {
      policy,
      policyError,
      tools,
      history,
      contextFiles,
      mcp,
      workflows,
      secrets,
      gitleaks: gl.status,
      languages: Object.fromEntries(Object.entries(languages).sort(([a], [b]) => a.localeCompare(b))),
      sourceFiles,
      team,
      claudeSettings,
      answers: opts.answers ?? null,
    },
  };
}
