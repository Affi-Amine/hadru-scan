import type { McpServerInfo } from "../../core/index.js";
import type { FileIndex } from "../files.js";

export const MCP_CONFIG_PATHS = [
  ".mcp.json",
  ".cursor/mcp.json",
  ".vscode/mcp.json",
  ".gemini/settings.json",
];

export interface McpFacts {
  servers: McpServerInfo[];
  configs: string[];
  /** Config files that exist but do not parse. */
  unreadable: string[];
}

const ENV_REF = /^\s*(\$\{[^}]+\}|\$[A-Z_][A-Z0-9_]*|\$\{env:[^}]+\}|\{\{[^}]+\}\})?\s*$/;
const SECRET_KEY = /(key|token|secret|password|passwd|pat|auth|credential)/i;

/** A literal, non-placeholder value in an env/header slot that looks like a credential. */
function isLiteralSecret(key: string, value: unknown): boolean {
  if (typeof value !== "string" || !value || ENV_REF.test(value)) return false;
  if (/\$\{|\$[A-Z_]/.test(value)) return false;
  if (/^(your|<|xxx|changeme|example|placeholder|todo|dummy)/i.test(value)) return false;
  return SECRET_KEY.test(key) && value.length >= 8;
}

const LAUNCHERS: Record<string, (args: string[]) => string | null> = {
  npx: firstPositional,
  bunx: firstPositional,
  uvx: firstPositional,
  pnpx: firstPositional,
  pnpm: (a) => (a[0] === "dlx" ? firstPositional(a.slice(1)) : null),
  yarn: (a) => (a[0] === "dlx" ? firstPositional(a.slice(1)) : null),
  npm: (a) => (a[0] === "exec" ? firstPositional(a.slice(1)) : null),
  docker: (a) =>
    a[0] === "run" ? (a.slice(1).find((x) => !x.startsWith("-") && /[/:]|^[a-z]/.test(x)) ?? null) : null,
};

function firstPositional(args: string[]): string | null {
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a === "--from" || a === "--package" || a === "-p") return args[i + 1] ?? null;
    if (!a.startsWith("-")) return a;
  }
  return null;
}

/** `pkg@1.2.3`, `@scope/pkg@1.2.3`, `image:tag` or `image@sha256:` count as pinned; `latest` does not. */
export function isPinnedSpec(launcher: string, spec: string): boolean {
  if (launcher === "docker") return /(:[\w.-]+|@sha256:[a-f0-9]+)$/.test(spec) && !/:latest$/.test(spec);
  if (launcher === "uvx") return /(==|@)\d/.test(spec);
  const at = spec.lastIndexOf("@");
  if (at <= 0) return false;
  const version = spec.slice(at + 1);
  return /^\d/.test(version) || /^[~^]?\d/.test(version);
}

function serverInfo(
  name: string,
  cfg: Record<string, unknown>,
  configPath: string,
  localDeps: ReadonlySet<string>,
): McpServerInfo {
  const url =
    typeof cfg.url === "string" ? cfg.url : typeof cfg.serverUrl === "string" ? cfg.serverUrl : null;
  const type = typeof cfg.type === "string" ? cfg.type : null;
  const command = typeof cfg.command === "string" ? cfg.command : null;
  const args = Array.isArray(cfg.args) ? cfg.args.filter((a): a is string => typeof a === "string") : [];
  let transport: McpServerInfo["transport"] = "unknown";
  if (type === "sse") transport = "sse";
  else if (type === "http" || type === "streamable-http" || url) transport = "http";
  else if (command || type === "stdio") transport = "stdio";

  let pinned = true;
  if (command) {
    const launcher = command.split("/").pop() ?? command;
    const pick = LAUNCHERS[launcher];
    const spec = pick ? pick(args) : null;
    // `pnpm my-script` (no dlx) runs the repo's own script; `npx nx` runs the locked local dependency.
    // An explicit version tag (`@latest`) still downloads from the registry.
    if (pick && spec) pinned = isPinnedSpec(launcher, spec) || (launcher !== "docker" && localDeps.has(spec));
  }
  let literalSecretsInEnv = 0;
  for (const slot of [cfg.env, cfg.headers]) {
    if (!slot || typeof slot !== "object") continue;
    for (const [k, v] of Object.entries(slot)) if (isLiteralSecret(k, v)) literalSecretsInEnv += 1;
  }
  // Secrets passed as CLI args (`--api-key sk-...`).
  for (let i = 0; i < args.length - 1; i++) {
    const flag = args[i] as string;
    if (flag.startsWith("-") && isLiteralSecret(flag, args[i + 1])) literalSecretsInEnv += 1;
  }
  return { name, configPath, transport, pinned, literalSecretsInEnv };
}

export async function readMcp(
  files: FileIndex,
  read: (p: string) => Promise<string | null>,
  /** Packages the repo declares (any package.json): `npx <dep>` runs the locked local copy. */
  localDeps: ReadonlySet<string> = new Set(),
): Promise<McpFacts> {
  const servers: McpServerInfo[] = [];
  const configs: string[] = [];
  const unreadable: string[] = [];
  // Configs passed with `claude --mcp-config <file>` (often `.claude/mcp-config.json` in a CI job) are
  // project MCP configs too; only files with an `mcpServers`/`servers` block count.
  const extra = [
    ...files.list("/.claude/*.json").filter((p) => !/\/settings(\.local)?\.json$/.test(p)),
    ...files.list("mcp-config.json"),
    ...files.list("/*.mcp.json"),
  ].filter((p) => !MCP_CONFIG_PATHS.includes(p));
  for (const path of [...MCP_CONFIG_PATHS, ...new Set(extra)]) {
    if (!files.exists(path)) continue;
    const text = await read(path);
    let json: Record<string, unknown>;
    try {
      // Tolerate JSONC comments in VS Code files.
      json = JSON.parse((text ?? "").replace(/^\s*\/\/.*$/gm, ""));
    } catch {
      if (MCP_CONFIG_PATHS.includes(path)) unreadable.push(path);
      continue;
    }
    const block = (json.mcpServers ?? json.servers) as Record<string, unknown> | undefined;
    if (!block || typeof block !== "object") continue;
    configs.push(path);
    for (const [name, cfg] of Object.entries(block).sort(([a], [b]) => a.localeCompare(b))) {
      if (cfg && typeof cfg === "object")
        servers.push(serverInfo(name, cfg as Record<string, unknown>, path, localDeps));
    }
  }
  return { servers, configs, unreadable };
}
