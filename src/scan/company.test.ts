import { createHash } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ScanReport } from "../core/index.js";
import { pathResolves } from "./detectors/context-files.js";
import { buildFileIndex } from "./files.js";
import { openGit } from "./git.js";
import { detectManifests } from "./manifests.js";
import { scan } from "./scan.js";
import { scanText } from "./secrets.js";
import { makeRepo } from "./test-helpers.js";

// Regression fixtures for false positives found by scanning private company-style repos
// (docs/research/scan-validation-2026-10-company.md). Synthetic: only the pattern is reproduced.

const NOW = new Date("2026-10-29T10:00:00Z");
const finding = (r: ScanReport, id: string) => {
  const f = r.findings.find((x) => x.checkId === id);
  if (!f) throw new Error(`no finding ${id}`);
  return f;
};
const json = (v: unknown) => JSON.stringify(v, null, 2);
const run = async (files: Record<string, string>, at?: string) =>
  scan(await makeRepo(files, [{ files: {} }], at), { now: NOW });

const pyproject = [
  "[tool.poetry]",
  'name = "api"',
  "[tool.poetry.dependencies]",
  'python = ">3.11,<3.12"',
  "[tool.poetry.group.dev.dependencies]",
  'pytest = "^8"',
  'pytest-cov = ">=7,<8"',
  'ruff = "0.11.6"',
  "[tool.ruff]",
  "line-length = 100",
  "",
].join("\n");

/** `api/` (Python) + `ui/` (TypeScript), no workspace file: a typical product monorepo. */
const folderMonorepo = {
  "package.json": "{}\n",
  "api/pyproject.toml": pyproject,
  "api/poetry.lock": "# lock\n",
  "api/README.md": "# api\n",
  "api/app/main.py": "def main():\n    return 1\n",
  "api/tests/test_main.py": "def test_main():\n    assert True\n",
  "ui/package.json": json({
    name: "ui",
    bin: { ui: "cli.js" },
    scripts: { build: "next build", lint: "eslint .", test: "vitest" },
    devDependencies: { eslint: "^9", vitest: "^3" },
  }),
  "ui/package-lock.json": "{}\n",
  "ui/README.md": "# ui\n",
  "ui/eslint.config.js": "export default [];\n",
  "ui/src/a.ts": "export const a = 1;\n",
  "ui/Dockerfile": "FROM node:22\n",
  ".pre-commit-config.yaml":
    "repos:\n  - repo: https://github.com/astral-sh/ruff-pre-commit\n    hooks:\n      - id: ruff\n",
};

describe("monorepo without a workspace file (Repo A)", () => {
  it("reads sub-project manifests: commands, linters, coverage, lockfiles, runtime and docs", async () => {
    const r = await run(folderMonorepo);
    const a2 = finding(r, "A2");
    expect(a2.score).toBe(10);
    expect(a2.evidence.map((e) => e.note)).toEqual([
      "test: cd api && pytest",
      "build: cd ui && npm run build",
      "lint: cd api && ruff check .",
    ]);
    expect(finding(r, "A5").score).toBe(10); // ruff in pre-commit, eslint config in ui/
    expect(finding(r, "A7").score).toBe(10); // pytest-cov in api/pyproject.toml
    expect(finding(r, "A8").evidence.map((e) => e.path)).toContain("api/poetry.lock");
    expect([finding(r, "B4").score, finding(r, "B4").evidence[0]?.note]).toEqual([10, "folders"]);
    // Poetry's `python = ">3.11,<3.12"`; a sub-project with `bin` does not make the repo a library.
    expect(finding(r, "B7").evidence[0]?.note).toBe("python 3.11 (EOL 2027-10-31)");
  });

  it("ignores tooling, docs and sample folders, and keeps a root single-package repo as it was", async () => {
    const files = await buildFileIndex(
      await makeRepo({
        "package.json": json({ name: "app", scripts: { test: "vitest" } }),
        "examples/demo/package.json": "{}\n",
        "docs/package.json": "{}\n",
        "benchmarks/x/pyproject.toml": "\n",
        "src/a.ts": "x\n",
      }),
      await openGit("/nonexistent"),
    );
    const m = await detectManifests(files, async () => "{}");
    expect([m.subProjects, m.workspace]).toEqual([[], null]);
  });
});

describe("app in a sub-folder under a bare root (Repo C)", () => {
  const files = {
    "README.md": "# product\n",
    "mobile/package.json": json({
      name: "mobile",
      scripts: { test: "jest", lint: "eslint .", typecheck: "tsc --noEmit" },
      devDependencies: { jest: "^30", eslint: "^9" },
    }),
    "mobile/package-lock.json": "{}\n",
    "mobile/.nvmrc": "22\n",
    "mobile/eslint.config.js": "export default [];\n",
    "mobile/src/App.tsx": "export const App = 1;\n",
    "mobile/src/store/auth.ts": "export const s = 1;\n",
    "mobile/src/components/Page.web.tsx": "export const P = 1;\n",
    "mobile/e2e/login.spec.ts": "test\n",
    "docs/NOTES.md": "# notes\n",
    "CLAUDE.md": [
      "# Project",
      "The app lives in `mobile/`. The root is `product/`.",
      "- Entry: `src/App.tsx`; state in `store/auth.ts`; web twins are `*.web.tsx` files like `components/Page.web`.",
      "- E2E specs in `e2e/`; notes in `product/docs/NOTES.md`.",
      "- Old: `src/old/main.ts`.",
      "",
    ].join("\n"),
  };

  it("finds the app's commands, lockfile and Node pin, and resolves paths written from the app folder", async () => {
    const base = await mkdtemp(join(tmpdir(), "hx-scan-test-"));
    const r = await run(files, join(base, "product"));
    expect(finding(r, "A2").evidence.map((e) => e.note)).toEqual([
      "test: cd mobile && npm test",
      "lint: cd mobile && npm run lint",
    ]);
    expect(finding(r, "A5").score).toBe(5);
    expect(finding(r, "A8").summary?.en).toBe("Lockfile and pinned versions, no container");
    expect(finding(r, "B7").evidence[0]).toEqual({ path: "mobile/.nvmrc", note: "node 22 (EOL 2027-04-30)" });
    // Only the really dead path is left; the repo-name prefix (`product/docs/…`) is stripped.
    expect(finding(r, "C3").evidence.map((e) => e.note)).toEqual(["src/old/main.ts"]);
  });

  it("path resolution: tail match, folder in a sub-project, extensionless import, suffix pattern", async () => {
    const idx = await buildFileIndex(await makeRepo(files), await openGit("/nonexistent"));
    expect(pathResolves(idx, "CLAUDE.md", "store/auth.ts")).toBe(true);
    expect(pathResolves(idx, "CLAUDE.md", "e2e/")).toBe(true);
    expect(pathResolves(idx, "CLAUDE.md", "components/Page.web")).toBe(true);
    expect(pathResolves(idx, "CLAUDE.md", ".web.tsx")).toBe(true);
    expect(pathResolves(idx, "CLAUDE.md", "store/gone.ts")).toBe(false);
  });
});

describe("workspace globs name the packages, not every folder below them (Repo F)", () => {
  it("`apps/*` matches apps/web but not apps/web/assets", async () => {
    const files = await buildFileIndex(
      await makeRepo({
        "package.json": json({ name: "mono", private: true, workspaces: ["apps/*", "packages/*"] }),
        "apps/web/mix.exs": "defmodule Web.MixProject do\nend\n",
        "apps/web/assets/package.json": "{}\n",
        "apps/web/test/package.json": "{}\n",
        "packages/ui/package.json": "{}\n",
      }),
      await openGit("/nonexistent"),
    );
    const read = async (p: string) =>
      p === "package.json"
        ? json({ name: "mono", private: true, workspaces: ["apps/*", "packages/*"] })
        : "{}";
    expect((await detectManifests(files, read)).workspace?.packageDirs).toEqual(["apps/web", "packages/ui"]);
  });
});

describe("Elixir umbrella (Repo F)", () => {
  const mix = (deps: string) =>
    `defmodule App.MixProject do\n  def project, do: [app: :app, elixir: "~> 1.19", test_coverage: [tool: ExCoveralls]]\n  defp deps, do: [${deps}]\nend\n`;
  const files = {
    "package.json": json({ name: "mono", private: true, workspaces: ["apps/*"] }),
    "bun.lock": "{}\n",
    "apps/core/mix.exs": mix('{:credo, "~> 1.7", only: :dev}, {:dialyxir, "~> 1.4", only: :dev}'),
    "apps/core/mix.lock": "%{}\n",
    "apps/core/.formatter.exs": "[inputs: []]\n",
    "apps/core/README.md": "# core\n",
    "apps/core/lib/core.ex": "defmodule Core do\n  def hello, do: :world\nend\n",
    "apps/core/test/core_test.exs": "defmodule CoreTest do\n  use ExUnit.Case\nend\n",
    "apps/core/priv/repo/structure.sql": `${"CREATE TABLE t (id int);\n".repeat(1200)}`,
    "apps/core/AGENTS.md": "# Core\nThe lock lives in `Core.Bookings.Lock`; see `lib/core.ex`.\n",
  };

  it("recognises mix projects: ExUnit, mix commands, Credo, Dialyzer, coverage, mix.lock", async () => {
    const r = await run(files);
    expect(finding(r, "A1").evidence.map((e) => e.note)).toContain("framework: exunit");
    expect(finding(r, "A2").evidence.map((e) => e.note)).toEqual([
      "test: cd apps/core && mix test",
      "build: cd apps/core && mix compile",
      "lint: cd apps/core && mix credo",
    ]);
    expect(finding(r, "A4").summary?.en).toBe("Dialyzer configured, not in CI");
    expect(finding(r, "A5").summary?.en).toBe("Configured, but nothing enforces it");
    expect(finding(r, "A7").score).toBe(10);
    expect(finding(r, "A8").evidence.map((e) => e.path)).toContain("apps/core/mix.lock");
    expect(r.repo.languages).toEqual({ Elixir: 4 }); // .ex + .exs (mix.exs, .formatter.exs, the test)
    expect(finding(r, "B1").score).toBe(10); // the 1,200-line structure.sql dump is not source
    expect(finding(r, "C3").summary?.en).toBe("1 paths resolve"); // a module name is not a path
  });

  it("counts `mix test` and `mix credo` in CI", async () => {
    const r = await run({
      ...files,
      ".github/workflows/ci.yml":
        "on: [pull_request]\njobs:\n  t:\n    runs-on: ubuntu-latest\n    steps:\n      - run: mix test\n      - run: mix credo --strict\n",
    });
    expect(finding(r, "A3").score).toBe(10);
  });
});

describe("MCP config passed with --mcp-config (Repo A)", () => {
  it("reads `.claude/mcp-config.json` as a project MCP config", async () => {
    const r = await run({
      "src/a.ts": "x\n",
      ".claude/mcp-config.json": json({
        mcpServers: {
          notion: {
            command: "npx",
            args: ["-y", "@notionhq/notion-mcp-server"],
            env: { NOTION_TOKEN: `${"$"}{NOTION_TOKEN}` },
          },
        },
      }),
      ".claude/launch.json": json({ configurations: [] }),
    });
    expect(r.inventory.mcpServers).toEqual([
      {
        name: "notion",
        configPath: ".claude/mcp-config.json",
        transport: "stdio",
        pinned: false,
        literalSecretsInEnv: 0,
      },
    ]);
    expect(finding(r, "D5").status).toBe("partial");
  });
});

describe("D1 on committed .env files (Repos A, D)", () => {
  const random = (seed: string) => createHash("sha256").update(seed).digest("base64url").slice(0, 40);
  const guid = "3f2b8c1e-9a4d-4e7f-b6c5-1d2e3f4a5b6c";

  it("keeps a random secret high, reviews GUIDs and dev defaults, skips identifier names", () => {
    const hits = (text: string) => scanText("infra/.env.prod", text).map((h) => [h.confidence, h.reason]);
    expect(hits(`AUTH_CLIENT_SECRET=${random("a")}\n`)).toEqual([["high", undefined]]);
    expect(hits(`API_KEY_AUTH_REGISTRATION_ID=${guid}\n`)).toEqual([]);
    expect(hits(`WEBHOOK_SECRET=${guid}\n`)).toEqual([["review", "GUID (often an identifier)"]]);
    expect(hits("DB_PASSWORD=postgres\n")).toEqual([["review", "dev default or placeholder"]]);
  });

  it("flags a Supabase service-role JWT in history, not the public anon key", () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const jwt = (role: string) =>
      [b64({ alg: "HS256", typ: "JWT" }), b64({ iss: "supabase", ref: "abcdefgh", role }), random(role)].join(
        ".",
      );
    const text = `const url = "https://x.supabase.co";\nconst key = "${jwt("service_role")}";\nconst anon = "${jwt("anon")}";\n`;
    expect(scanText("scripts/populate.js", text).map((h) => [h.ruleId, h.line, h.confidence])).toEqual([
      ["supabase-service-role-key", 2, "high"],
    ]);
  });
});

describe("small JS/TS fixes (Repos B, D)", () => {
  it("counts `next lint` as a known linter", async () => {
    const r = await run({
      "package.json": json({ name: "web", scripts: { lint: "next lint" }, dependencies: { next: "15" } }),
      "app/page.tsx": "export default function P() { return null; }\n",
    });
    expect(finding(r, "A5").summary?.en).toBe("Configured, but nothing enforces it");
  });

  it("does not count a Next.js route named `test` as a test; a test named error.js still counts", async () => {
    const page = { "package.json": json({ name: "web" }), "app/test/page.tsx": "export default 1;\n" };
    const r = await run(page);
    expect(finding(r, "A1").summary?.en).toBe("No tests found");
    const r2 = await run({ ...page, "test/acceptance/error.js": "it('x', () => {});\n" });
    expect(finding(r2, "A1").summary?.en).toBe("1 test file(s), no test framework declared");
  });
});

describe("context file with the wrong case (Repo A)", () => {
  it("reads `api/Agents.md` and says its name is not the one tools look up", async () => {
    const r = await run({
      "api/main.py": "x = 1\n",
      "api/Agents.md": "# API\nRun `pytest` in `api/`.\n",
      ".claude/skills/sync/SKILL.md": "# skill\n",
    });
    expect(r.inventory.contextFiles.map((f) => f.path)).toEqual(["api/Agents.md"]);
    const c1 = finding(r, "C1");
    expect(c1.summary?.en).toBe("Tools without context: claude-code");
    expect(c1.evidence.map((e) => e.path)).toContain("api/Agents.md");
  });
});
