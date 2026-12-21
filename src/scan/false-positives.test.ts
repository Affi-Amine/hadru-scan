import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ScanReport } from "../core/index.js";
import { functionLengths } from "./checks/legibility/b3-functions.js";
import { scan } from "./scan.js";
import { scanText } from "./secrets.js";
import { FAKE, type FixtureCommit, makeRepo } from "./test-helpers.js";

// Regression fixtures for false positives found by scanning real open-source repos
// (docs/research/scan-validation-2026-10.md). Synthetic: only the pattern is reproduced.

const NOW = new Date("2026-10-28T10:00:00Z");
const finding = (r: ScanReport, id: string) => {
  const f = r.findings.find((x) => x.checkId === id);
  if (!f) throw new Error(`no finding ${id}`);
  return f;
};
const pkg = (json: Record<string, unknown>) => JSON.stringify(json, null, 2);
const BEGIN = `-----BEGIN ${"PRIVATE"} KEY-----`;
const END = `-----END ${"PRIVATE"} KEY-----`;

describe("D1: PEM headers need a key body", () => {
  it("ignores a helper that builds a PEM from an interpolation", () => {
    const helper = [
      "async function exportPem(key: CryptoKey): Promise<string> {",
      "  const exported = await crypto.subtle.exportKey('pkcs8', key)",
      `  return \`${BEGIN}\\n\${encodeBase64(exported)}\\n${END}\``,
      "}",
    ].join("\n");
    expect(scanText("src/utils/jwt/jwt.test.ts", helper)).toEqual([]);
    expect(scanText("src/pem.ts", helper)).toEqual([]);
    expect(scanText("src/pem.ts", `const h = "${BEGIN}"\nconst body = "..."\n`)).toEqual([]);
  });

  it("flags a real body: high outside tests, 'to review' in test and fixture paths", () => {
    const pem = FAKE.privateKey();
    expect(scanText("deploy/key.pem", pem).map((h) => h.confidence)).toEqual(["high"]);
    // Also inside one string literal with \n escapes.
    const inline = `const k = "${pem.replace(/\n/g, "\\n")}";`;
    expect(scanText("src/config.ts", inline).map((h) => h.confidence)).toEqual(["high"]);
    for (const p of ["src/a.test.ts", "test/fixtures/key.pem", "__tests__/k.pem", "pkg/testdata/k.pem"])
      expect(
        scanText(p, pem).map((h) => [h.confidence, h.reason]),
        p,
      ).toEqual([["review", "test path"]]);
  });

  it("only high-confidence secrets lower the score; test keys are listed to review, not scored", async () => {
    const dir = await makeRepo({}, [
      {
        files: {
          "package.json": pkg({ name: "x", scripts: { test: "vitest" } }),
          "src/index.ts": "export const x = 1;\n",
          "test/fixtures/server.key": `${FAKE.privateKey()}\n`,
        },
      },
    ]);
    const r = await scan(dir, { now: NOW });
    const d1 = finding(r, "D1");
    expect(d1.status).toBe("pass");
    expect(d1.score).toBe(10);
    expect(d1.summary?.en).toContain("to review");
    expect(d1.summary?.en).toContain("not scored");
    expect(r.overall.capsApplied).toEqual([]);
    expect(r.inventory.secrets).toEqual([expect.objectContaining({ confidence: "review" })]);
    expect(JSON.stringify(r)).not.toContain(FAKE.privateKeyBody().slice(0, 40));
  });
});

describe("A4: strict through the root config and its extends chain", () => {
  const files = {
    "package.json": pkg({ name: "lib", scripts: { test: "vitest", typecheck: "tsc -b" } }),
    "src/index.ts": "export const x = 1;\n",
    "tsconfig.base.json": '{\n  // shared\n  "compilerOptions": { "strict": true, },\n}\n',
    "tsconfig.json": pkg({ files: [], references: [{ path: "./tsconfig.build.json" }] }),
    "tsconfig.build.json": pkg({ extends: "./tsconfig.base.json", include: ["src"] }),
    "benchmarks/fetch/tsconfig.json": pkg({ compilerOptions: { target: "ES2022" } }),
    "examples/app/tsconfig.json": pkg({ compilerOptions: { strict: false } }),
  };

  it("finds strict in tsconfig.base.json and ignores benchmark/example configs", async () => {
    const r = await scan(await makeRepo(files), { now: NOW });
    const a4 = finding(r, "A4");
    expect(a4.score).toBe(5); // strict, but no CI step
    expect(a4.evidence.map((e) => e.path)).toEqual(["tsconfig.build.json"]);
  });

  it("still fails when the main config is not strict", async () => {
    const loose = { ...files, "tsconfig.base.json": pkg({ compilerOptions: { strictNullChecks: true } }) };
    expect(finding(await scan(await makeRepo(loose), { now: NOW }), "A4").score).toBe(0);
  });

  it("gives partial credit when only a package build config is strict (NestJS layout)", async () => {
    const nestLike = {
      "package.json": pkg({ name: "mono", private: true, scripts: { test: "jest" } }),
      "packages/core/index.ts": "export const x = 1;\n",
      "tsconfig.json": pkg({ compilerOptions: { noImplicitAny: false, strictNullChecks: true } }),
      "packages/tsconfig.build.json": pkg({ compilerOptions: { strict: true, noImplicitAny: false } }),
    };
    expect(finding(await scan(await makeRepo(nestLike), { now: NOW }), "A4").score).toBe(3);
  });
});

describe("A5: more linters and lint scripts", () => {
  const base = {
    "src/index.ts": "export const x = 1;\n",
    ".github/workflows/ci.yml": "on: [pull_request]\njobs:\n  ci:\n    steps:\n      - run: pnpm run check\n",
  };

  it("recognises `vp lint` / `vp fmt` (Vite+) scripts", async () => {
    const dir = await makeRepo({
      ...base,
      "package.json": pkg({
        name: "x",
        scripts: { check: "vp check", lint: "vp lint src", format: "vp fmt --check src" },
      }),
    });
    const a5 = finding(await scan(dir, { now: NOW }), "A5");
    expect(a5.score).toBe(10);
  });

  it("gives partial credit to a lint script whose tool is unknown", async () => {
    const dir = await makeRepo({
      "src/index.ts": "export const x = 1;\n",
      "package.json": pkg({ name: "x", scripts: { lint: "./scripts/house-linter.sh" } }),
    });
    const a5 = finding(await scan(dir, { now: NOW }), "A5");
    expect([a5.status, a5.score]).toEqual(["partial", 5]);
  });
});

describe("B7: a library's engines is a support floor", () => {
  const lib = pkg({
    name: "lib",
    version: "1.0.0",
    main: "dist/cjs/index.js",
    exports: { ".": "./dist/index.js" },
    engines: { node: ">=16.9.0" },
  });

  it("judges a library by .tool-versions, not engines", async () => {
    const dir = await makeRepo({ "package.json": lib, ".tool-versions": "nodejs 24.1.0\npnpm 10.0.0\n" });
    const b7 = finding(await scan(dir, { now: NOW }), "B7");
    expect([b7.status, b7.evidence[0]?.path]).toEqual(["pass", ".tool-versions"]);
  });

  it("judges a library by the newest version its CI tests", async () => {
    const dir = await makeRepo({
      "package.json": lib,
      ".github/workflows/ci.yml":
        "on: [pull_request]\njobs:\n  t:\n    strategy:\n      matrix:\n        node-version: [16, 18, 22]\n    steps:\n      - uses: actions/setup-node@v4\n",
    });
    const b7 = finding(await scan(dir, { now: NOW }), "B7");
    expect([b7.status, b7.evidence[0]?.note]).toEqual(["pass", "node 22 (EOL 2027-04-30)"]);
  });

  it("is n/a for a library with only engines, and still flags an app", async () => {
    expect(finding(await scan(await makeRepo({ "package.json": lib }), { now: NOW }), "B7").status).toBe(
      "n/a",
    );
    const app = pkg({ name: "app", private: true, main: "dist/index.js", engines: { node: ">=16.9.0" } });
    expect(finding(await scan(await makeRepo({ "package.json": app }), { now: NOW }), "B7").status).toBe(
      "fail",
    );
  });
});

describe("cost: contributors are not employees", () => {
  // `driveBy` contributors (1 commit each) and 2 regulars (3 commits each).
  const commits = (driveBy = 30): FixtureCommit[] => [
    ...Array.from({ length: driveBy }, (_, i) => ({
      files: { [`docs/c${i}.md`]: `fix ${i}\n` },
      email: `contributor${i}@example.test`,
    })),
    ...Array.from({ length: 6 }, (_, i) => ({
      files: { [`src/m${i}.js`]: `export const m${i} = ${i};\n` },
      email: `maintainer${i % 2}@example.test`,
    })),
  ];
  const lib = {
    "package.json": pkg({ name: "lib", version: "1.0.0", exports: "./index.js" }),
    LICENSE: "MIT\n",
  };

  it("detects an open-source repo: no TND exposure, category F n/a", async () => {
    const r = await scan(await makeRepo(lib, commits()), { now: NOW });
    expect(r.cost.openSource?.reasons.join(" ")).toMatch(/LICENSE \+ npm package/);
    expect(r.cost.openSource?.reasons.join(" ")).toMatch(/32 authors in 90 days, 30 with a single commit/);
    expect(r.cost.scenarios).toEqual([]);
    expect(r.categories.find((c) => c.category === "cost")?.score).toBeNull();
    expect(finding(r, "F5").summary?.en).toContain("--team-size");
  });

  it("--team-size takes precedence; a git estimate counts only authors with ≥ 3 commits", async () => {
    const withFlag = await scan(await makeRepo(lib, commits()), { now: NOW, teamSize: 4 });
    expect([withFlag.cost.teamSize, withFlag.cost.teamSizeSource, withFlag.cost.openSource]).toEqual([
      4,
      "flag",
      null,
    ]);
    expect(finding(withFlag, "F5").summary?.en).toContain("4 developer(s) (--team-size)");

    const app = { "package.json": pkg({ name: "app", private: true }) };
    const internal = await scan(await makeRepo(app, commits(5)), { now: NOW });
    expect(internal.cost.openSource).toBeNull();
    expect([internal.cost.teamSize, internal.cost.teamSizeSource]).toEqual([2, "git-estimate"]);
  });
});

describe("B3: function length", () => {
  it("measures brace and indentation functions, skipping control flow", () => {
    const ts = [
      "export function a() {",
      "  if (x) {",
      "    y();",
      "  }",
      "}",
      "const b = async () => {",
      "  z();",
      "};",
    ];
    expect(functionLengths("src/a.ts", ts.join("\n"))).toEqual([5, 3]);
    const py = ["def a():", "    x = 1", "", "    return x", "def b():", "    pass"];
    expect(functionLengths("src/a.py", py.join("\n"))).toEqual([4, 2]);
  });
});

describe("partial clones stay offline", () => {
  it("does not read blob history from a blob:none clone (it would download objects)", async () => {
    const src = await makeRepo({}, [
      { files: { "src/a.js": "export const a = 1;\n", "deploy/k.pem": `${FAKE.privateKey()}\n` } },
      { files: { "deploy/k.pem": "removed\n" } },
    ]);
    execFileSync("git", ["config", "uploadpack.allowFilter", "true"], { cwd: src });
    const dir = join(await mkdtemp(join(tmpdir(), "hx-partial-")), "clone");
    execFileSync("git", ["clone", "-q", "--filter=blob:none", `file://${src}`, dir], { stdio: "pipe" });
    const objects = () => execFileSync("git", ["count-objects", "-v"], { cwd: dir }).toString();
    const before = objects();
    const r = await scan(dir, { now: NOW });
    expect(objects()).toBe(before);
    expect(finding(r, "B2").status).toBe("n/a");
    expect(finding(r, "D1").summary?.en).toContain("partial clone");
    expect(r.inventory.secrets).toEqual([]);
  });
});
