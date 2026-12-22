import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { scan } from "../scan/index.js";
import { goodRepoFiles, makeRepo } from "../scan/test-helpers.js";
import { buildProgram } from "./program.js";
import { gradeBelow, type ScanCliOptions, scanCommand } from "./scan.js";

const ESC = String.fromCharCode(27);
let repo: string;
const tmps: string[] = [];

beforeAll(async () => {
  // A bare repo: no tests, no CI, no context file → grade F.
  repo = await makeRepo({ "README.md": "# demo\n", "src/a.ts": "export const a = 1;\n" }, [
    { files: {}, message: "init" },
  ]);
});

afterEach(async () => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
  for (const d of tmps.splice(0)) await rm(d, { recursive: true, force: true });
});

async function run(opts: Partial<ScanCliOptions>): Promise<{ out: string; dir: string; err: string }> {
  const outRoot = await mkdtemp(join(tmpdir(), "hs-cli-"));
  tmps.push(outRoot);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await scanCommand(repo, { lang: "en", out: outRoot, format: "md", ...opts });
  const [scanId] = await readdir(outRoot);
  return {
    out: log.mock.calls.map((c) => String(c[0])).join("\n"),
    err: error.mock.calls.map((c) => String(c[0])).join("\n"),
    dir: join(outRoot, scanId ?? ""),
  };
}

describe("gradeBelow", () => {
  it("orders A > B > C > D > F", () => {
    expect(gradeBelow("D", "C")).toBe(true);
    expect(gradeBelow("C", "C")).toBe(false);
    expect(gradeBelow("A", "F")).toBe(false);
    expect(gradeBelow("F", "D")).toBe(true);
  });
});

describe("scanCommand", () => {
  it("ci gate fails below threshold", async () => {
    const { err } = await run({ ci: true, minGrade: "C" });
    expect(process.exitCode).toBe(1);
    expect(err).toContain("is below --min-grade C");
  });

  it("--min-grade alone turns the gate on", async () => {
    const { err } = await run({ minGrade: "C" });
    expect(process.exitCode).toBe(1);
    expect(err).toContain("is below --min-grade C");
  });

  it("without --ci or --min-grade there is no gate", async () => {
    await run({});
    expect(process.exitCode).not.toBe(1);
  });

  it("ci gate passes at threshold", async () => {
    await run({ ci: true, minGrade: "F" });
    expect(process.exitCode).not.toBe(1);
  });

  it("stdout is the terminal summary", async () => {
    const { out } = await run({});
    expect(out).toContain("/100");
    expect(out.startsWith("# ")).toBe(false);
  });

  it("--ci prints no colour", async () => {
    const { out } = await run({ ci: true, minGrade: "F" });
    expect(out).not.toContain(`${ESC}[`);
  });

  it("report path is absolute when --out is outside the current directory", async () => {
    const { out, dir } = await run({});
    expect(out).toContain(`Full report →\n ${dir}`);
  });

  it("--markdown keeps the old output", async () => {
    const { out } = await run({ markdown: true });
    expect(out.startsWith("# ")).toBe(true);
  });

  it("files on disk unchanged", async () => {
    const { dir } = await run({});
    const files = await readdir(dir);
    expect(files).toEqual(expect.arrayContaining(["scan.json", "scorecard.en.md", "scorecard.fr.md"]));
  });

  it("scan.json is the scan() result, untouched by the CLI", async () => {
    const { dir } = await run({ ci: true, minGrade: "F" });
    const raw = await readFile(join(dir, "scan.json"), "utf8");
    expect(raw).not.toContain(`${ESC}[`);
    const direct = JSON.parse(JSON.stringify(await scan(repo, { lang: "en", exec: false })));
    const fromCli = JSON.parse(raw);
    for (const o of [direct, fromCli]) {
      delete o.generatedAt;
      delete o.scanId;
    }
    expect(fromCli).toEqual(direct);
  });
});

describe("portfolio --ci", () => {
  it("gates on the worst repo grade", async () => {
    const parent = await mkdtemp(join(tmpdir(), "hs-portfolio-"));
    tmps.push(parent);
    await makeRepo({}, [{ files: goodRepoFiles(), message: "init" }], join(parent, "good"));
    await makeRepo({}, [{ files: { "README.md": "# bare\n" }, message: "init" }], join(parent, "bare"));
    const outRoot = await mkdtemp(join(tmpdir(), "hs-cli-"));
    tmps.push(outRoot);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await scanCommand(parent, { lang: "en", out: outRoot, format: "md", ci: true, minGrade: "D" });
    expect(process.exitCode).toBe(1);
    expect(error.mock.calls.map((c) => String(c[0])).join("\n")).toContain("grade F is below --min-grade D");
  });
});

describe("program", () => {
  it("rejects an invalid --min-grade", async () => {
    const program = buildProgram()
      .exitOverride()
      .configureOutput({ writeErr: () => {} });
    await expect(
      program.parseAsync(["node", "hadru-scan", ".", "--ci", "--min-grade", "Z"]),
    ).rejects.toMatchObject({ code: "commander.invalidArgument" });
  });
});
