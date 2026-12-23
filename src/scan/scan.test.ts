import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScanReport } from "../core/index.js";
import { findRepos, scanPortfolio } from "./portfolio.js";
import { scan } from "./scan.js";
import { FAKE, goodRepoFiles, makeRepo } from "./test-helpers.js";
import type { CommandRunner } from "./types.js";

const finding = (r: ScanReport, id: string) => {
  const f = r.findings.find((x) => x.checkId === id);
  if (!f) throw new Error(`no finding ${id}`);
  return f;
};

const NOW = new Date("2026-10-28T10:00:00Z");

describe("scan: fixture repos", () => {
  it("scores a well-equipped repo high, with no caps", async () => {
    const dir = await makeRepo({}, [{ files: goodRepoFiles(), message: "init" }]);
    const r = await scan(dir, { now: NOW });
    expect(() => ScanReport.parse(r)).not.toThrow();
    expect(r.repo.git).toBe(true);
    expect(r.overall.capsApplied).toEqual([]);
    expect(["A", "B"]).toContain(r.overall.grade);
    for (const id of ["A1", "A2", "A3", "A4", "A5", "C1", "C2", "C3", "D1", "D2", "D3", "D6", "E4", "E5"])
      expect(finding(r, id).status, id).toBe("pass");
    expect(finding(r, "A6").status).toBe("n/a"); // no --exec
    expect(r.inventory.tools.map((t) => t.tool)).toContain("claude-code");
    expect(r.cost.activeAuthors90d).toBe(1);
  });

  it("scores a bare repo low and finds dead commands, dead paths and conflicts", async () => {
    const dir = await makeRepo({}, [
      {
        files: {
          "package.json": JSON.stringify({ name: "bad", scripts: { start: "node index.js" } }),
          "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
          "index.js": "console.log('hi');\n",
          "AGENTS.md":
            "# Agents\nInstall with `npm install`, run `npm run deploy` then `pnpm test`.\nConfig lives in `src/missing.ts`.\n",
          "CLAUDE.md": "# Claude\n## Commands\nUse `make build`.\n",
        },
      },
    ]);
    const r = await scan(dir, { now: NOW });
    expect(r.overall.grade).toBe("F");
    expect(finding(r, "A1").status).toBe("fail");
    expect(finding(r, "A3").status).toBe("fail");
    const c2 = finding(r, "C2");
    expect(c2.evidence.map((e) => e.note)).toEqual(["npm run deploy", "pnpm test", "make build"]);
    expect(c2.score).toBe(0); // every command cited is dead
    expect(finding(r, "C3").evidence).toEqual([{ path: "AGENTS.md", line: 3, note: "src/missing.ts" }]);
    expect(finding(r, "C6").evidence.some((e) => e.note?.includes("says npm, repo uses pnpm"))).toBe(true);
    // Claude Code reads only CLAUDE.md, which doesn't import AGENTS.md.
    expect(finding(r, "C1").status).toBe("partial");
    expect(r.topFixes).toHaveLength(3);
    for (const f of r.topFixes) {
      expect(f.paths.length + f.action.en.length).toBeGreaterThan(0);
      expect(f.pointsGained).toBeGreaterThan(0);
    }
  });

  // Regression (benchmarks/scan-demo): one dead command out of two used to cost 2 points, so the
  // context category stayed at A 94 with `npm run e2e` missing.
  it("a dead command in CLAUDE.md pulls the context category below A", async () => {
    const dir = await makeRepo({}, [
      {
        files: {
          "frontend/package.json": JSON.stringify({ name: "ui", scripts: { test: "ng test" } }),
          "frontend/src/app.ts": "export const x = 1;\n",
          "CLAUDE.md":
            "# App\n\n## Commands\n\n- UI tests: `cd frontend && npm test`\n- E2E: `cd frontend && npm run e2e`\n",
        },
        // As in the demo: CLAUDE.md written with Claude Code and never edited by hand (C8 partial).
        message: "docs: add CLAUDE.md\n\nCo-Authored-By: Claude <noreply@anthropic.com>",
      },
    ]);
    const r = await scan(dir, { now: NOW });
    const c2 = finding(r, "C2");
    expect(c2.status).toBe("partial");
    expect(c2.score).toBe(5);
    expect(c2.evidence).toEqual([{ path: "CLAUDE.md", line: 6, note: "npm run e2e" }]);
    expect(finding(r, "C8").status).toBe("partial");
    const context = r.categories.find((c) => c.category === "context");
    expect(context?.grade).toBe("B"); // was A (C2 8/10)
  });

  it("caps at D on a secret, and never writes the value anywhere", async () => {
    const key = FAKE.aws();
    const pem = FAKE.privateKey();
    const dir = await makeRepo({}, [
      {
        files: {
          ...goodRepoFiles(),
          "src/config.ts": `export const cfg = {\n  region: "eu",\n  key: "${key}",\n};\n`,
        },
      },
      { files: { "deploy/id_rsa.txt": `${pem}\n` }, message: "add key" },
      { files: { "deploy/id_rsa.txt": "removed\n" }, message: "remove key" },
    ]);
    const r = await scan(dir, { now: NOW });
    const d1 = finding(r, "D1");
    expect(d1.status).toBe("fail");
    expect(r.overall.capsApplied).toContainEqual({ checkId: "D1", grade: "D" });
    expect(r.overall.score).toBeLessThanOrEqual(69);
    expect(["D", "F"]).toContain(r.overall.grade);
    expect(r.inventory.secrets).toEqual([
      expect.objectContaining({
        ruleId: "private-key",
        path: "deploy/id_rsa.txt",
        line: 1,
        commit: expect.any(String),
      }),
      expect.objectContaining({ ruleId: "aws-access-key-id", path: "src/config.ts", line: 3, commit: null }),
    ]);
    const top = r.topFixes[0];
    expect(top?.checkIds).toEqual(["D1"]);
    expect(top?.removesCap).toBe(true);
    expect(top?.action.en).toContain("deploy/id_rsa.txt:1");

    const json = JSON.stringify(r);
    expect(json).not.toContain(key);
    expect(json).not.toContain(key.slice(4));
    expect(json).not.toContain(FAKE.privateKeyBody().slice(0, 40));
  });

  it("an allowlisted fingerprint is not reported", async () => {
    const dir = await makeRepo({ ...goodRepoFiles(), "src/config.ts": `const k = "${FAKE.aws()}";\n` });
    const first = await scan(dir, { now: NOW });
    const fp = first.inventory.secrets[0]?.fingerprint;
    expect(fp).toBeDefined();
    const dir2 = await makeRepo({
      ...goodRepoFiles(),
      "src/config.ts": `const k = "${FAKE.aws()}";\n`,
      ".hx/policy.yaml": `scope: internal\nallowlist:\n  secrets: ["${fp}"]\n`,
    });
    expect((await scan(dir2, { now: NOW })).inventory.secrets).toEqual([]);
  });

  it("caps a client-restricted repo with AI config at D and makes it fix #1", async () => {
    const dir = await makeRepo({}, [
      {
        files: { ...goodRepoFiles(), ".hx/policy.yaml": "scope: client-restricted\n" },
        message: "init\n\nCo-Authored-By: Claude <noreply@anthropic.com>",
      },
    ]);
    const r = await scan(dir, { now: NOW });
    expect(r.repo.scope).toBe("client-restricted");
    expect(finding(r, "E5").status).toBe("fail");
    expect(r.overall.capsApplied).toContainEqual({ checkId: "E5", grade: "D" });
    expect(r.overall.score).toBeLessThanOrEqual(69);
    expect(r.topFixes[0]?.checkIds).toEqual(["E5"]);
    expect(r.inventory.history.aiMarkedCommits90d).toBe(1);
    expect(finding(r, "E5").summary?.en).toBe(
      "AI agent configuration found in a repository marked client-restricted",
    );
  });

  it("is deterministic: same commit, same flags → identical scan.json apart from timestamps", async () => {
    const dir = await makeRepo({}, [
      { files: goodRepoFiles() },
      { files: { "src/b.ts": "export const b = 1;\n" } },
    ]);
    const strip = (r: ScanReport) => JSON.stringify({ ...r, scanId: "", generatedAt: "" });
    const a = await scan(dir, { now: new Date("2026-10-28T10:00:00Z") });
    const b = await scan(dir, { now: new Date("2027-03-01T10:00:00Z") });
    expect(strip(a)).toBe(strip(b));
  });

  it("runs the test command only with --exec, through the injected runner", async () => {
    const dir = await makeRepo(goodRepoFiles());
    const calls: string[] = [];
    const runner: CommandRunner = {
      async run(cmd, opts) {
        calls.push(`${opts.setup?.join(";")} | ${cmd}`);
        return { exitCode: 0, durationMs: 42_000, timedOut: false };
      },
    };
    const off = await scan(dir, { now: NOW, runner });
    expect(calls).toEqual([]);
    expect(finding(off, "A6").status).toBe("n/a");
    const on = await scan(dir, { now: NOW, runner, exec: true });
    expect(calls).toEqual(["pnpm install | pnpm test"]);
    expect(finding(on, "A6")).toMatchObject({ status: "pass", confidence: "measured" });
    expect(on.categories.find((c) => c.category === "verification")?.confidence).toBe("measured");
  });

  it("does not borrow a parent repo's git (e.g. a home-dir repo)", async () => {
    const parent = await makeRepo({}, [
      { files: { "child/package.json": "{}", "child/a.ts": "export {};\n" } },
    ]);
    const r = await scan(join(parent, "child"), { now: NOW });
    expect(r.repo.git).toBe(false);
    expect(r.repo.headCommit).toBe("none");
    expect(r.repo.languages).toEqual({ TypeScript: 1 });
  });
});

describe("scanPortfolio", () => {
  it("finds repos one level down and summarises them, weighted by activity", async () => {
    const parent = await makeRepo({ "notes.txt": "not a repo\n" });
    const alpha = await makeRepo({}, [{ files: goodRepoFiles() }], join(parent, "alpha"));
    const beta = await makeRepo({}, [{ files: { "index.js": "1;\n" } }], join(parent, "beta"));
    await mkdir(join(parent, "plain-dir"));
    expect(await findRepos(parent)).toEqual([alpha, beta]);
    const { portfolio, reports } = await scanPortfolio(parent, [alpha, beta], { now: NOW });
    expect(reports).toHaveLength(2);
    expect(portfolio.rows.map((r) => r.name)).toEqual(["alpha", "beta"]);
    const [a, b] = portfolio.rows;
    expect((a?.score ?? 0) > (b?.score ?? 0)).toBe(true);
    const mean = ((a?.score ?? 0) + (b?.score ?? 0)) / 2; // one commit each → equal weights
    expect(portfolio.overall?.score).toBeCloseTo(mean, 0);
    expect(portfolio.activeAuthorsSum).toBe(2);
  });
});
