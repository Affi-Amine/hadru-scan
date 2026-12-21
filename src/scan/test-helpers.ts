import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";

export interface FixtureCommit {
  files: Record<string, string>;
  message?: string;
  email?: string;
  /** ISO date; defaults to 2026-10-01 plus the commit index in days. */
  date?: string;
}

/** Builds a temp repo. With `commits`, each one is committed with fixed dates and a test identity. Test-only. */
export async function makeRepo(
  files: Record<string, string>,
  commits: FixtureCommit[] = [],
  at?: string,
): Promise<string> {
  const dir = at ?? (await mkdtemp(join(tmpdir(), "hx-scan-test-")));
  await mkdir(dir, { recursive: true });
  const write = async (fs: Record<string, string>) => {
    for (const [rel, content] of Object.entries(fs)) {
      await mkdir(dirname(join(dir, rel)), { recursive: true });
      await writeFile(join(dir, rel), content);
    }
  };
  await write(files);
  if (!commits.length) return dir;
  const git = (args: string[], env: Record<string, string> = {}) =>
    execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], {
      cwd: dir,
      env: { ...process.env, ...env },
      stdio: "pipe",
    });
  git(["init", "-q", "-b", "main"]);
  for (const [i, c] of commits.entries()) {
    await write(c.files);
    git(["add", "-A"]);
    const date = c.date ?? new Date(Date.UTC(2026, 9, 1 + i)).toISOString();
    const email = c.email ?? "dev@example.test";
    git(["commit", "-q", "--allow-empty", "-m", c.message ?? `commit ${i}`], {
      GIT_AUTHOR_NAME: "Dev",
      GIT_AUTHOR_EMAIL: email,
      GIT_COMMITTER_NAME: "Dev",
      GIT_COMMITTER_EMAIL: email,
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    });
  }
  return dir;
}

const pemHeader = () => `-----BEGIN ${"RSA"} PRIVATE ${"KEY"}-----`;
const pemFooter = () => `-----END ${"RSA"} PRIVATE ${"KEY"}-----`;
/** High-entropy base64 lines, 64 chars each, like a real PEM body (hash output, not a key). */
const pemBody = () =>
  (
    ["a", "b", "c"]
      .map((s) => createHash("sha512").update(`hx-fake-${s}`).digest("base64"))
      .join("")
      .replace(/=/g, "")
      .match(/.{1,64}/g) ?? []
  ).join("\n");

/** Fake secrets assembled at runtime so this source file never matches a secret rule itself. */
export const FAKE = {
  aws: () => ["AKIA", "Z7Q2", "X9W4", "V8U3", "T6S1"].join(""),
  privateKeyHeader: pemHeader,
  privateKeyFooter: pemFooter,
  privateKeyBody: pemBody,
  /** A full fake PEM block. */
  privateKey: () => [pemHeader(), pemBody(), pemFooter()].join("\n"),
};

/** A small but well-equipped TypeScript repo. */
export function goodRepoFiles(): Record<string, string> {
  return {
    "package.json": JSON.stringify(
      {
        name: "good",
        packageManager: "pnpm@10.1.0",
        engines: { node: ">=22" },
        scripts: {
          test: "vitest run --coverage",
          build: "tsc -b",
          lint: "biome check .",
          typecheck: "tsc --noEmit",
        },
        devDependencies: { vitest: "^3.2.4", typescript: "~5.9", "@biomejs/biome": "^2.6.3" },
      },
      null,
      2,
    ),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    ".nvmrc": "22\n",
    "tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
    "biome.json": "{}\n",
    "vitest.config.ts": "export default { test: { coverage: { provider: 'v8' } } };\n",
    ".devcontainer/devcontainer.json": "{}\n",
    ".gitignore": "node_modules/\n.env*\n*.pem\n*.key\n",
    ".pre-commit-config.yaml":
      "repos:\n  - repo: https://github.com/gitleaks/gitleaks\n    hooks:\n      - id: gitleaks\n",
    ".github/workflows/ci.yml": [
      "on:",
      "  pull_request:",
      "  push:",
      "    branches: [main]",
      "jobs:",
      "  ci:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - run: pnpm install",
      "      - run: pnpm lint",
      "      - run: pnpm typecheck",
      "      - run: pnpm test",
      "",
    ].join("\n"),
    ".github/CODEOWNERS": "* @acme/platform\n",
    "README.md": `# good\n\n${"A small service that does one thing well. ".repeat(14)}\n\n\`\`\`sh\npnpm install\npnpm test\npnpm build\n\`\`\`\n`,
    "docs/adr/0001-typescript.md": "# ADR 1\n",
    "AI_POLICY.md": "# AI policy\nClaude Code allowed on internal repos.\n",
    ".hx/policy.yaml": "scope: internal\n",
    "AGENTS.md": [
      "# AGENTS.md",
      "## Commands",
      "- Test: `pnpm test`",
      "- Build: `pnpm build`",
      "- Lint: `pnpm lint`",
      "## Layout",
      "- `src/` sources, entry `src/index.ts`",
      "",
    ].join("\n"),
    "CLAUDE.md": "@AGENTS.md\n",
    ".claude/settings.json": JSON.stringify({
      permissions: { deny: ["Read(**/.env)", "Read(**/*.pem)"], allow: ["Bash(pnpm test)"] },
      hooks: {
        PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "./scripts/guard.sh" }] }],
      },
    }),
    "src/index.ts": "export const add = (a: number, b: number) => a + b;\n",
    "src/index.test.ts":
      "import { expect, it } from 'vitest';\nimport { add } from './index';\nit('adds', () => expect(add(1, 2)).toBe(3));\n",
  };
}

/**
 * Drops every PATH entry holding an executable `gitleaks`, so scans in tests use the built-in rules only
 * whatever is installed on the machine. Tests that exercise gitleaks pass a fake binary explicitly.
 * Run once before any test (vitest `setupFiles`); git.ts copies PATH when it is imported, after this.
 */
export function hideGitleaksFromPath(): void {
  const hasGitleaks = (dir: string) =>
    ["gitleaks", "gitleaks.exe"].some((n) => {
      try {
        accessSync(join(dir, n), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
  process.env.PATH = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((d) => !d || !hasGitleaks(d))
    .join(delimiter);
}
