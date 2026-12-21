import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ScanReport } from "../core/index.js";
import { findGitleaks, mergeSecrets } from "./gitleaks.js";
import { scan } from "./scan.js";
import { placeholderReason } from "./secrets.js";
import { hideGitleaksFromPath, makeRepo } from "./test-helpers.js";

// gitleaks is never installed for these tests: a shell script stands in for it, logs its arguments and
// copies a fixture JSON report (redacted, like `--redact` output) to --report-path.

const NOW = new Date("2026-10-28T10:00:00Z");
const hex = (s: string, n: number) => createHash("sha256").update(s).digest("hex").slice(0, n);
/** Fake tokens built at runtime so this file never matches a secret rule itself. */
const PAT = ["glpat", hex("hx-gl-1", 20)].join("-");
const PAT_TEST = ["glpat", hex("hx-gl-2", 20)].join("-");
const PAT_OLD = ["glpat", hex("hx-gl-3", 20)].join("-");
const OPENAI = ["sk", "proj", hex("hx-oa", 48)].join("-");

const finding = (r: ScanReport, id: string) => {
  const f = r.findings.find((x) => x.checkId === id);
  if (!f) throw new Error(`no finding ${id}`);
  return f;
};

/** A redacted gitleaks leak: no `Secret` or `Match` value, like `gitleaks detect --redact`. */
const leak = (RuleID: string, File: string, StartLine: number, line: string, value: string, Commit = "") => ({
  RuleID,
  Description: RuleID,
  File,
  StartLine,
  EndLine: StartLine,
  StartColumn: line.indexOf(value) + 1,
  EndColumn: line.indexOf(value) + value.length,
  Match: "REDACTED",
  Secret: "REDACTED",
  Commit,
  Author: "",
  Email: "",
  Message: "",
  Fingerprint: `${Commit ? `${Commit}:` : ""}${File}:${RuleID}:${StartLine}`,
});

async function fakeGitleaks(tree: unknown[], history: unknown[], exitCode = 0) {
  const dir = await mkdtemp(join(tmpdir(), "hx-fake-gitleaks-"));
  const log = join(dir, "calls.log");
  await writeFile(join(dir, "tree.json"), JSON.stringify(tree));
  await writeFile(join(dir, "history.json"), JSON.stringify(history));
  const bin = join(dir, "gitleaks");
  await writeFile(
    bin,
    `#!/bin/sh
echo "$*" >> "${log}"
report=""; src="${join(dir, "history.json")}"
while [ $# -gt 0 ]; do
  case "$1" in
    --report-path) report="$2"; shift ;;
    --no-git) src="${join(dir, "tree.json")}" ;;
  esac
  shift
done
[ ${exitCode} -ne 0 ] && exit ${exitCode}
cp "$src" "$report"
`,
  );
  await chmod(bin, 0o755);
  const calls = async () =>
    (await readFile(log, "utf8").catch(() => "")).split("\n").filter(Boolean) as string[];
  return { bin, dir, calls };
}

const settingsLine = `export const token = "${PAT}";`;
const testLine = `export const k = "${PAT_TEST}";`;
const defaultsLine = "API_TOKEN=your-token-here";
const envLine = `OPENAI_API_KEY=${OPENAI}`;

async function leakyRepo(): Promise<{ dir: string; oldSha: string }> {
  const dir = await makeRepo({}, [
    {
      files: {
        ".gitignore": "local/\n",
        "src/settings.ts": `${settingsLine}\n`,
        "src/defaults.ts": `${defaultsLine}\n`,
        "test/fixtures/keys.ts": `${testLine}\n`,
        ".env": `# local\n${envLine}\n`,
        "local/notes.txt": `${PAT}\n`,
      },
    },
    { files: { "old.txt": `${PAT_OLD}\n` }, message: "add old" },
    { files: { "old.txt": "removed\n" }, message: "remove old" },
  ]);
  const oldSha = execFileSync("git", ["rev-parse", "HEAD~1"], { cwd: dir }).toString().trim();
  return { dir, oldSha };
}

describe("D1: gitleaks (fake binary)", () => {
  it("merges gitleaks findings with the built-in rules, by file:line, values never stored", async () => {
    const { dir, oldSha } = await leakyRepo();
    const fake = await fakeGitleaks(
      [
        leak("gitlab-pat", "src/settings.ts", 1, settingsLine, PAT),
        leak("gitlab-pat", "./test/fixtures/keys.ts", 1, testLine, PAT_TEST),
        leak("generic-api-key", join(dir, "src/defaults.ts"), 1, defaultsLine, "your-token-here"),
        leak("openai-api-key", ".env", 2, envLine, OPENAI), // built-in already has it
        leak("gitlab-pat", "local/notes.txt", 1, PAT, PAT), // gitignored: not part of the repo
      ],
      [
        leak("gitlab-pat", "old.txt", 1, PAT_OLD, PAT_OLD, oldSha),
        leak("gitlab-pat", "src/settings.ts", 1, settingsLine, PAT, oldSha), // same file:line as the tree
      ],
    );
    const r = await scan(dir, { now: NOW, gitleaks: fake.bin });

    const fromGitleaks = r.inventory.secrets
      .filter((s) => s.ruleId.startsWith("gitleaks:"))
      .map(({ fingerprint, ...s }) => s);
    expect(fromGitleaks).toEqual([
      {
        ruleId: "gitleaks:gitlab-pat",
        path: "old.txt",
        line: 1,
        commit: oldSha.slice(0, 7),
        confidence: "high",
      },
      {
        ruleId: "gitleaks:generic-api-key",
        path: "src/defaults.ts",
        line: 1,
        commit: null,
        confidence: "review",
        reason: "dev default or placeholder",
      },
      { ruleId: "gitleaks:gitlab-pat", path: "src/settings.ts", line: 1, commit: null, confidence: "high" },
      {
        ruleId: "gitleaks:gitlab-pat",
        path: "test/fixtures/keys.ts",
        line: 1,
        commit: null,
        confidence: "review",
        reason: "test path",
      },
    ]);
    // .env:2 comes from the built-in rules only (one row per value).
    expect(r.inventory.secrets.filter((s) => s.path === ".env").map((s) => s.ruleId)).toEqual([
      "openai-api-key",
    ]);
    // Fingerprint of the matched text, like the built-in rules: same token, same fingerprint.
    const settings = r.inventory.secrets.find((s) => s.path === "src/settings.ts");
    expect(settings?.fingerprint).toBe(createHash("sha256").update(PAT).digest("hex").slice(0, 12));

    const d1 = finding(r, "D1");
    expect(d1.status).toBe("fail");
    expect(d1.evidence).toContainEqual({ note: "gitleaks: used" });
    expect(d1.summary?.fr).toContain("règles intégrées + gitleaks");

    // Tree with --no-git, then history; always --redact, JSON report, no banner.
    const calls = await fake.calls();
    expect(calls).toHaveLength(2);
    for (const c of calls)
      expect(c).toMatch(/^detect --no-banner --redact --report-format json --report-path /);
    expect(calls[0]).toContain("--no-git");
    expect(calls[1]).not.toContain("--no-git");

    const json = JSON.stringify(r);
    for (const v of [PAT, PAT_TEST, PAT_OLD, OPENAI, "your-token-here", hex("hx-gl-1", 20)])
      expect(json).not.toContain(v);
  });

  it("skips the history run on a partial clone", async () => {
    const { dir } = await leakyRepo();
    execFileSync("git", ["config", "extensions.partialClone", "origin"], { cwd: dir });
    const fake = await fakeGitleaks([], [leak("gitlab-pat", "old.txt", 1, PAT_OLD, PAT_OLD, "abc1234")]);
    const r = await scan(dir, { now: NOW, gitleaks: fake.bin });
    const calls = await fake.calls();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("--no-git");
    expect(r.inventory.secrets.some((s) => s.path === "old.txt")).toBe(false);
  });

  it("falls back to the built-in rules when gitleaks fails, and says so", async () => {
    const { dir } = await leakyRepo();
    const fake = await fakeGitleaks([leak("gitlab-pat", "src/settings.ts", 1, settingsLine, PAT)], [], 2);
    const r = await scan(dir, { now: NOW, gitleaks: fake.bin });
    expect(r.inventory.secrets.some((s) => s.ruleId.startsWith("gitleaks:"))).toBe(false);
    expect(finding(r, "D1").evidence).toContainEqual({ note: "gitleaks: failed" });
  });

  it("--no-gitleaks never runs it; an absent binary is a silent fallback with a note", async () => {
    const { dir } = await leakyRepo();
    const fake = await fakeGitleaks([leak("gitlab-pat", "src/settings.ts", 1, settingsLine, PAT)], []);
    const skipped = await scan(dir, { now: NOW, gitleaks: false });
    expect(await fake.calls()).toEqual([]);
    expect(finding(skipped, "D1").evidence).toContainEqual({ note: "gitleaks: skipped" });

    // Lookup on PATH: found in the fake's folder, absent from an empty one. git keeps its own PATH.
    expect(await findGitleaks(fake.dir)).toBe(fake.bin);
    const empty = await mkdtemp(join(tmpdir(), "hx-no-gitleaks-"));
    expect(await findGitleaks(empty)).toBeNull();
    const saved = process.env.PATH;
    process.env.PATH = empty;
    let absent: ScanReport;
    try {
      absent = await scan(dir, { now: NOW });
    } finally {
      process.env.PATH = saved;
    }
    const d1 = finding(absent, "D1");
    expect(d1.evidence).toContainEqual({ note: "gitleaks: absent" });
    expect(d1.summary?.fr).toContain("gitleaks non installé : règles intégrées seulement");
    expect(absent.inventory.secrets.some((s) => s.ruleId.startsWith("gitleaks:"))).toBe(false);
  });
});

describe("test suite is hermetic about gitleaks", () => {
  it("hides any gitleaks on PATH, so scans without a binary use the built-in rules only", async () => {
    // The vitest setup file already ran: nothing on PATH, whatever the machine has installed.
    expect(await findGitleaks()).toBeNull();
    const fake = await fakeGitleaks([], []);
    const saved = process.env.PATH;
    process.env.PATH = [fake.dir, saved].join(delimiter);
    try {
      expect(await findGitleaks()).toBe(fake.bin);
      hideGitleaksFromPath();
      expect(await findGitleaks()).toBeNull();
      expect(process.env.PATH).toBe(saved);
    } finally {
      process.env.PATH = saved;
    }
  });
});

describe("gitleaks helpers", () => {
  it("keeps the built-in finding when both report the same file:line", () => {
    const s = (ruleId: string, path: string, line: number) => ({
      ruleId,
      path,
      line,
      commit: null,
      fingerprint: "f",
      confidence: "high" as const,
    });
    expect(
      mergeSecrets(
        [s("aws-access-key-id", "a.ts", 3)],
        [s("gitleaks:aws", "a.ts", 3), s("gitleaks:x", "a.ts", 1)],
      ),
    ).toEqual([s("gitleaks:x", "a.ts", 1), s("aws-access-key-id", "a.ts", 3)]);
  });

  it("applies the placeholder lists to a matched text", () => {
    expect(placeholderReason("API_KEY=changeme")).toBe("dev default or placeholder");
    expect(placeholderReason('token: "your_token"')).toBe("dev default or placeholder");
    expect(placeholderReason("AKIAIOSFODNN7EXAMPLE")).toBe("example value");
    expect(placeholderReason(`TOKEN=${hex("x", 32)}`)).toBeUndefined();
  });
});
