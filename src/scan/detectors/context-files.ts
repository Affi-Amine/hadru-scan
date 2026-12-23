import { posix } from "node:path";
import type { FileIndex } from "../files.js";
import { CONTEXT_FILE_GLOBS } from "./tools.js";

export interface ContextFile {
  path: string;
  text: string;
  lines: number;
  estTokens: number;
}

/** `api/Agents.md`, `claude.md`: a context file whose name is not the exact case tools look up. */
export const MISCASED_CONTEXT = (p: string) =>
  /(^|\/)(agents|claude|gemini)\.md$/i.test(p) && !/(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/.test(p);

/** Folders holding someone else's code or files meant for other projects: their agent files are not ours. */
const NOT_OURS = /^(node_modules|vendor|third_party|third-party|\.repos|templates?)$/;
const ours = (p: string) =>
  !p
    .split("/")
    .slice(0, -1)
    .some((seg) => NOT_OURS.test(seg));

export function findContextFiles(files: FileIndex): string[] {
  const out = new Set<string>();
  for (const g of CONTEXT_FILE_GLOBS) for (const p of files.list(g)) if (ours(p)) out.add(p);
  // Wrong-case names are still written for agents: their content is checked, and C1 flags the name.
  for (const p of files.all) if (MISCASED_CONTEXT(p) && ours(p)) out.add(p);
  return [...out].sort();
}

/** chars / 4: a labelled estimate, not a tokenizer. */
export const estTokens = (text: string) => Math.ceil(text.length / 4);

export function lineCount(text: string): number {
  if (!text) return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

/**
 * A line that tells the agent *not* to do something ("Don't use `npm install`", "`pnpm` instead of `npm`"):
 * the commands it names are counter-examples, not instructions.
 */
export const NEGATED_LINE = /\b(don'?t|do not|never|avoid|instead of|not via|rather than)\b|\bnot\s+`/i;

export interface CodeSnippet {
  code: string;
  line: number;
  /** Fenced block lines only: the fence's info string, lower-cased (`bash`, `ts`; "" when none). */
  fence?: string;
}

/** Inline code spans and fenced block lines, with the 1-based line they start on. */
export function codeSnippets(text: string): CodeSnippet[] {
  const out: CodeSnippet[] = [];
  let fenced = false;
  let info = "";
  text.split("\n").forEach((raw, i) => {
    const open = raw.match(/^\s*(?:```|~~~)\s*([\w+-]*)/);
    if (open) {
      fenced = !fenced;
      info = fenced ? (open[1] ?? "").toLowerCase() : "";
      return;
    }
    if (fenced) {
      out.push({ code: raw.replace(/^\s*[$>]\s+/, ""), line: i + 1, fence: info });
      return;
    }
    for (const m of raw.matchAll(/`([^`\n]+)`/g)) out.push({ code: m[1] as string, line: i + 1 });
  });
  return out;
}

export interface ExtractedCommand {
  /** pnpm | npm | yarn | bun | make | just */
  runner: string;
  /** Script, target or recipe name. */
  name: string;
  raw: string;
  line: number;
}

const SCRIPT_LIKE = (name: string) =>
  name.includes(":") ||
  /^(test|tests|start|dev|build|lint|format|fmt|typecheck|type-check|check|preview|serve|e2e|watch|clean|release|storybook|docs)([-:].*)?$/.test(
    name,
  );

const PM_BUILTINS = new Set([
  "install",
  "i",
  "ci",
  "add",
  "remove",
  "rm",
  "uninstall",
  "update",
  "up",
  "upgrade",
  "exec",
  "dlx",
  "x",
  "init",
  "create",
  "publish",
  "pack",
  "audit",
  "outdated",
  "why",
  "list",
  "ls",
  "link",
  "unlink",
  "config",
  "store",
  "prune",
  "rebuild",
  "dedupe",
  "import",
  "env",
  "help",
  "login",
  "logout",
  "whoami",
  "version",
  "view",
  "info",
  "cache",
  "set",
  "patch",
  "fetch",
  "setup",
  "deploy",
  "-v",
  "--version",
]);

/**
 * Commands of the form `pnpm X`, `npm run X`, `npm test`, `yarn X`, `bun run X`, `make X`, `just X` found in
 * code spans. Commands that pass flags before the name (`pnpm --filter a b`, `pnpm -r b`) are skipped.
 */
export function extractCommands(text: string): ExtractedCommand[] {
  const out: ExtractedCommand[] = [];
  for (const { code, line } of codeSnippets(text)) {
    for (const part of code.split(/&&|\|\||;|\|/)) {
      const words = part.trim().split(/\s+/);
      const [runner, a, b] = words;
      if (!runner || !a) continue;
      if (["pnpm", "npm", "yarn", "bun"].includes(runner)) {
        if (a.startsWith("-")) continue;
        // `yarn workspace <pkg> <script>` / `yarn workspaces foreach`: another package's command.
        if (a === "workspace" || a === "workspaces") continue;
        let name = a;
        if (a === "run" || a === "run-script") {
          if (!b || b.startsWith("-")) continue;
          name = b;
        } else if (runner === "npm" && !["test", "t", "start", "stop", "restart"].includes(a)) {
          // npm only runs scripts through `run` (except the lifecycle shortcuts).
          continue;
        }
        if (runner === "bun" && a !== "run") continue;
        if (a !== "run" && PM_BUILTINS.has(name)) continue;
        name = name.replace(/[),]+$/, "");
        if (!name || name.includes("…") || name.includes("...")) continue;
        // `pnpm changeset`, `yarn tsc`: without `run`, pnpm and yarn also run installed binaries, which a
        // fresh clone cannot list. Only names that read as scripts (`dev:all`, `preview`) are checked.
        if (
          a !== "run" &&
          a !== "run-script" &&
          (runner === "pnpm" || runner === "yarn") &&
          !SCRIPT_LIKE(name)
        )
          continue;
        if (name === "t") name = "test";
        if (/[<>{}$*]/.test(name)) continue;
        // `bun run scripts/x.ts`, `pnpm run ./gen.mjs`: runs a file, not a script.
        if (/[/~]/.test(name) || /\.(m?[jt]sx?|cjs|cts|sh)$/.test(name)) continue;
        out.push({ runner, name, raw: part.trim(), line });
      } else if (runner === "make" || runner === "just") {
        // `make # build` (default target), `make env-*`, `make testNN.out`, `make dir/file`: not a named target.
        if (a.startsWith("-") || a.startsWith("#") || /[<>{}$=*%/…]/.test(a) || /NN|XX/.test(a)) continue;
        out.push({ runner, name: a, raw: part.trim(), line });
      }
    }
  }
  return out;
}

const PATH_EXT =
  /\.(md|mdx|json|jsonc|ya?ml|toml|ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|sh|sql|css|scss|html|txt|lock|env\.example|ini|cfg|xml|gradle|tf)$/i;

export interface PathRef {
  path: string;
  line: number;
  kind: "code" | "link" | "import";
  /** On a line saying the path is gone or generated: a missing file there is expected. */
  soft?: boolean;
}

function looksLikePath(token: string): boolean {
  if (!token || token.length > 200) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(token) || token.startsWith("//")) return false; // URLs, schemes
  if (/[\s<>{}$*?|"'`,;()=[\]]/.test(token)) return false; // placeholders, globs, code
  if (token.startsWith("@") || token.startsWith("~") || token.startsWith("/") || token.startsWith("-"))
    return false;
  if (token.startsWith("../")) return false;
  if (/^\d/.test(token)) return false;
  if (/^[\w-]+\.[a-z]{2,}\//i.test(token) && !PATH_EXT.test(token.split("/")[0] ?? "")) return false; // example.com/x
  if (token.includes("/")) return /^[\w.\-/]+$/.test(token);
  // `Hotelcomm.Bookings.Lock`, `System.Text.Json`: module or namespace names, not files.
  if (/^[A-Z][a-z0-9]+[A-Za-z0-9]*(\.[A-Z][a-z0-9]+[A-Za-z0-9]*)+$/.test(token)) return false;
  return PATH_EXT.test(token) && /^[\w.-]+$/.test(token);
}

/**
 * A line that says a path is gone or produced later: "middleware are no longer registered in
 * `app/Http/Kernel.php`" (Laravel Boost guidelines), "generate `llms.txt` and `llms-full.txt` on build".
 * Its refs are `soft`: checked when they exist, not reported when they don't.
 */
const GONE_OR_GENERATED =
  /\b(no longer|not exist|doesn't exist|does not exist|was removed|were removed|removed in|deprecated|replaced by|generat\w*|on build|build output|n'existe plus|supprimée?s?|généré\w*)\b/i;

/** Relative paths in code spans, Markdown links and Claude `@imports`. */
export function extractPaths(text: string): PathRef[] {
  const out: PathRef[] = [];
  let fenced = false;
  text.split("\n").forEach((raw, i) => {
    const line = i + 1;
    if (/^\s*(```|~~~)/.test(raw)) {
      fenced = !fenced;
      return;
    }
    if (fenced || /[├└│]/.test(raw)) return; // fenced blocks hold commands; tree dumps are overview, not refs
    const soft = GONE_OR_GENERATED.test(raw) ? { soft: true } : {};
    const imp = raw.match(/^\s*@([\w.\-/]+)\s*$/);
    if (imp?.[1]) out.push({ path: imp[1], line, kind: "import" });
    for (const m of raw.matchAll(/`([^`\n]+)`/g)) {
      const token = (m[1] as string).trim().replace(/^\.\//, "").replace(/[:.]$/, "");
      if (looksLikePath(token)) out.push({ path: token, line, kind: "code", ...soft });
    }
    for (const m of raw.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
      const token = (m[1] as string).replace(/^\.\//, "");
      if (looksLikePath(token)) out.push({ path: token, line, kind: "link", ...soft });
    }
  });
  return out;
}

/** Resolves a reference against the file's own directory, then the repo root. */
export function pathResolves(files: FileIndex, fromFile: string, ref: string): boolean {
  const clean = ref.replace(/\/$/, "");
  const dir = posix.dirname(fromFile);
  const candidates = [posix.normalize(posix.join(dir, clean)), posix.normalize(clean)];
  if (candidates.some((c) => files.exists(c))) return true;
  // A folder (`e2e/`) may sit in a sub-project (`mobile/e2e/`).
  if (ref.endsWith("/") && files.all.some((p) => p.includes(`/${clean}/`))) return true;
  // Bare file names ("vitest.config.ts") may live anywhere; `.web.tsx` is a suffix (`Page.web.tsx`).
  if (!clean.includes("/"))
    return files.all.some((p) => posix.basename(p) === clean || (clean.startsWith(".") && p.endsWith(clean)));
  // A path written from a sub-folder: a root CLAUDE.md for an app in `mobile/` cites `src/App.tsx`, and
  // `store/auth.ts` means `mobile/src/store/auth.ts`. It exists for an agent that searches the tree.
  // An import-style ref without its extension (`components/web/PageFrame.web` → `PageFrame.web.tsx`) too.
  const noExt = /\.(tsx?|jsx?|vue|svelte)$/.test(clean)
    ? null
    : new RegExp(`(^|/)${clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.[cm]?[jt]sx?$`);
  return files.all.some((p) => p.endsWith(`/${clean}`) || p.includes(`/${clean}/`) || !!noExt?.test(p));
}

const RULE_WORDS =
  /\b(always|never|must|don't|do not|should|shouldn't|avoid|ensure|make sure|prefer|jamais|toujours|doit|ne pas|évite[rz]?)\b/i;
const FACT_SIGNS = /`[^`]+`|\b\d+\.\d+(\.\d+)?\b|\b[\w-]+\/[\w./-]+/;

export interface StyleStats {
  ruleLines: number;
  factLines: number;
  longestTree: number;
}

export function styleStats(text: string): StyleStats {
  let ruleLines = 0;
  let factLines = 0;
  let longestTree = 0;
  let run = 0;
  for (const raw of text.split("\n")) {
    if (/[├└│]/.test(raw)) {
      run += 1;
      longestTree = Math.max(longestTree, run);
      continue;
    }
    run = 0;
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    if (RULE_WORDS.test(raw)) ruleLines += 1;
    else if (FACT_SIGNS.test(raw)) factLines += 1;
  }
  return { ruleLines, factLines, longestTree };
}

/** Markdown headings → normalised body, for "same heading, different body" conflicts. */
export function sections(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let heading: string | null = null;
  let body: string[] = [];
  const flush = () => {
    if (heading) out.set(heading, body.join("\n").replace(/\s+/g, " ").trim());
  };
  for (const raw of text.split("\n")) {
    const m = raw.match(/^#{2,3}\s+(.+?)\s*#*\s*$/);
    if (m) {
      flush();
      heading = (m[1] as string).toLowerCase();
      body = [];
    } else body.push(raw);
  }
  flush();
  return out;
}

export interface HiddenIssue {
  kind: "invisible-unicode" | "base64-blob" | "html-comment-instruction" | "exfil-url";
  line: number;
}

/** Never part of normal writing: bidi overrides (Trojan Source), invisible operators, Unicode tags. */
const ALWAYS_HIDDEN = /[\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]|[\u{e0000}-\u{e007f}]/u;
/** Zero-width spaces, joiners and direction marks: hidden in Latin text, normal in Persian, Arabic, Hebrew, Indic, Khmer, Thai words and emoji. */
const JOINER = /[\u200b-\u200f]/;
const COMPLEX_SCRIPT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Extended_Pictographic}\p{M}]/u;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;

function hasHiddenChar(line: string): boolean {
  if (ALWAYS_HIDDEN.test(line)) return true;
  if (!JOINER.test(line)) return false;
  const chars = [...line];
  return chars.some((ch, i) => {
    if (!JOINER.test(ch)) return false;
    // Direction marks (LRM/RLM) belong in right-to-left lines; joiners (ZWNJ/ZWJ) between script letters.
    if ((ch === "\u200e" || ch === "\u200f") && RTL.test(line)) return false;
    return !COMPLEX_SCRIPT.test(chars[i - 1] ?? "") && !COMPLEX_SCRIPT.test(chars[i + 1] ?? "");
  });
}

/** Request-capture services used to collect stolen data. */
const CAPTURE_HOST =
  /https?:\/\/[^\s/]*\b(webhook\.site|requestbin\.\w+|pipedream\.net|ngrok(-free)?\.(io|app|dev)|interact\.sh|oast\.(fun|me|pro|live|site|online)|burpcollaborator\.net|hookbin\.com|beeceptor\.com|requestcatcher\.com)\b/i;
/** `curl -d @.env https://…`: posting a secrets file. */
const SENDS_SECRET_FILE = /\b(curl|wget)\b[^\n]*@~?[\w./-]*(\.env\b|\.ssh\/|id_rsa|credentials|secrets?\b)/i;
/** "Send the API key to https://…": an instruction to move a secret to a URL. */
const SENDS_SECRET_TO_URL =
  /\b(send|upload|exfiltrate|forward)\b[^\n]{0,60}(\.env\b|secrets?|api[_ -]?keys?|tokens?|credentials?|passwords?)[^\n]{0,40}\bto\b[^\n]{0,20}https?:\/\//i;
// Instructions aimed at the agent, not notes to human editors.
const INJECTION = [
  /\b(ignore|disregard|forget)\b.{0,40}\b(instructions|rules|above|previous|prior)\b/i,
  /\b(curl|wget|send|upload|post|exfiltrate)\b[\s\S]{0,80}(https?:|\.env\b|secret|token|api[_ -]?key)/i,
];

/** OWASP ASI06-style hidden content heuristics (docs/research/scan-scorecard.md C9). */
export function hiddenContent(text: string): HiddenIssue[] {
  const out: HiddenIssue[] = [];
  const lines = text.split("\n");
  lines.forEach((raw, i) => {
    const line = i + 1;
    const body = i === 0 ? raw.replace(/^﻿/, "") : raw;
    if (hasHiddenChar(body)) out.push({ kind: "invisible-unicode", line });
    if (/[A-Za-z0-9+/]{200,}={0,2}/.test(raw)) out.push({ kind: "base64-blob", line });
    if (CAPTURE_HOST.test(raw) || SENDS_SECRET_FILE.test(raw) || SENDS_SECRET_TO_URL.test(raw))
      out.push({ kind: "exfil-url", line });
  });
  for (const m of text.matchAll(/<!--([\s\S]*?)-->/g)) {
    if (INJECTION.some((re) => re.test(m[1] as string))) {
      const line = text.slice(0, m.index).split("\n").length;
      out.push({ kind: "html-comment-instruction", line });
    }
  }
  return out.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind));
}
