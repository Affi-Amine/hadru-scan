import { describe, expect, it } from "vitest";
import {
  formatGateReport,
  type GateRunner,
  gateCommands,
  outputTail,
  runContextGate,
} from "./context-gate.js";
import { makeRepo } from "./test-helpers.js";

const PKG = JSON.stringify({
  name: "demo",
  packageManager: "pnpm@12.6.0",
  scripts: { test: "tsc -p tsconfig.spec.json && vp test --run", lint: "vp lint src" },
  devDependencies: { "vite-plus": "1.0.0", typescript: "6.0.3" },
});

const GOOD = `<!-- pin abc1234, written 2026-11-01 -->
# AGENTS.md

## Commands
- Install: \`pnpm install --frozen-lockfile\`
- Type-check tests: \`pnpm exec tsc -p tsconfig.spec.json\`
- One test file: \`pnpm exec vp test --run src/a.test.ts\`
- Lint: \`pnpm lint\`

## Don't
- Don't use \`npm install\`: the lockfile is pnpm's.
`;

function fakeRunner(fail: Record<string, string> = {}): GateRunner & { calls: [string, string][] } {
  const calls: [string, string][] = [];
  return {
    label: "fake",
    calls,
    async run(cmd, { network }) {
      calls.push([cmd, network]);
      const out = fail[cmd];
      return { exitCode: out ? 1 : 0, timedOut: false, durationMs: 1200, output: out ?? "ok\n" };
    },
  };
}

const repo = (agents: string, extra: Record<string, string> = {}) =>
  makeRepo({
    "package.json": PKG,
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "tsconfig.spec.json": "{}\n",
    "src/a.ts": "export const a = 1\n",
    "src/a.test.ts": "import { a } from './a'\n",
    "AGENTS.md": agents,
    "CLAUDE.md": "@AGENTS.md\n",
    ...extra,
  });

describe("gateCommands", () => {
  it("finds commands in inline spans and shell blocks, skips don'ts, placeholders and non-shell code", () => {
    const text = [
      "Use `pnpm`, and `src/a.ts` is a path.", // single word / path: not commands
      "- Test: `pnpm exec vp test --run src/a.test.ts`",
      "- One file: `pnpm exec vp test --run <file>`",
      "- Don't run `npm install` here.",
      "```bash",
      "# comment",
      "$ pnpm install \\",
      "    --frozen-lockfile",
      "CI=1 pnpm test",
      "```",
      "```ts",
      "pnpm build // not shell",
      "```",
      "```",
      "pnpm lint",
      "hello world",
      "```",
      "Again: `pnpm exec vp test --run src/a.test.ts`",
    ].join("\n");
    const { commands, excluded } = gateCommands(text);
    expect(commands).toEqual([
      { cmd: "pnpm exec vp test --run src/a.test.ts", line: 2, install: false },
      { cmd: "pnpm install --frozen-lockfile", line: 7, install: true },
      { cmd: "CI=1 pnpm test", line: 9, install: false },
      { cmd: "pnpm lint", line: 15, install: false },
    ]);
    expect(excluded).toEqual([
      { cmd: "pnpm exec vp test --run <file>", line: 3, reason: "placeholder" },
      { cmd: "npm install", line: 4, reason: "negated" },
    ]);
  });
});

describe("runContextGate", () => {
  it("passes a short, facts-only file whose commands all run; installs first, with network", async () => {
    const dir = await repo(GOOD);
    const runner = fakeRunner();
    const r = await runContextGate(dir, { runner });
    expect(runner.calls).toEqual([
      ["pnpm install --frozen-lockfile", "open"],
      ["pnpm exec tsc -p tsconfig.spec.json", "none"],
      ["pnpm exec vp test --run src/a.test.ts", "none"],
      ["pnpm lint", "none"],
    ]);
    expect(r.checks.map((c) => c.id)).toEqual(["C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"]);
    expect(r.checks.filter((c) => !c.ok)).toEqual([]);
    expect(r).toMatchObject({ passed: true, commandsOk: true, lines: { count: 11, ok: true }, notes: [] });
    expect(r.commands.find((c) => c.cmd === "npm install")?.status).toBe("skipped");
  });

  it("fails on a failing command, a placeholder, length and a broken script, and says why", async () => {
    const long = Array.from({ length: 55 }, (_, i) => `- fact ${i}: \`src/a.ts\``).join("\n");
    const dir = await repo(
      `# AGENTS.md\n- Test: \`tsc -p tsconfig.spec.json\`\n- File: \`pnpm exec vp test --run {file}\`\n- \`pnpm typecheck\`\n${long}\n`,
      { "CLAUDE.md": "# Project\n" },
    );
    const runner = fakeRunner({ "tsc -p tsconfig.spec.json": "bash: line 1: tsc: command not found\n" });
    const r = await runContextGate(dir, { runner });
    expect(r.passed).toBe(false);
    expect(r.lines).toEqual({ count: 59, max: 60, ok: true });
    const byCmd = Object.fromEntries(r.commands.map((c) => [c.cmd, c.status]));
    expect(byCmd).toEqual({
      "tsc -p tsconfig.spec.json": "fail",
      "pnpm exec vp test --run {file}": "placeholder",
      "pnpm typecheck": "pass",
    });
    expect(r.checks.find((c) => c.id === "C2")).toMatchObject({ ok: false });
    expect(r.notes).toHaveLength(2); // no first-line comment; CLAUDE.md is not just @AGENTS.md

    const text = formatGateReport(r);
    expect(text).toContain("Context gate: FAIL (AGENTS.md)");
    expect(text).toContain("FAIL    `tsc -p tsconfig.spec.json` (line 2, exit 1, 1.2s)");
    expect(text).toContain("| bash: line 1: tsc: command not found");
    expect(text).toContain("has a placeholder");
    expect(text).toMatch(/FAIL {4}C2 .*1 of 1 commands don.t exist/);
    expect(text).toContain("pnpm typecheck");

    const tooLong = await repo(`${GOOD}${"- x\n".repeat(50)}`);
    const r2 = await runContextGate(tooLong, { runner: fakeRunner() });
    expect(r2.lines).toMatchObject({ count: 61, ok: false });
    expect(r2.passed).toBe(false);
    expect(formatGateReport(r2)).toContain("(b) length: FAIL, 61 lines (max 60)");
  });

  it("without a runner, lists commands as not run and fails (a)", async () => {
    const r = await runContextGate(await repo(GOOD));
    expect(r.commandsOk).toBe(false);
    expect(r.commands.filter((c) => c.status === "not-run")).toHaveLength(4);
    expect(formatGateReport(r)).toContain("(no runner: not run)");
  });

  it("fails a file with no command at all", async () => {
    const r = await runContextGate(await repo("<!-- pin x -->\n# AGENTS.md\nNothing to run.\n"), {
      runner: fakeRunner(),
    });
    expect(r.commandsOk).toBe(false);
    expect(formatGateReport(r)).toContain("no shell command found");
  });
});

describe("outputTail", () => {
  it("keeps the last lines without ANSI codes", () => {
    expect(outputTail("a\n\x1b[31mb\x1b[0m\nc\n", 2)).toBe("b\nc");
    const vitest = [
      "     × preserves JSX attribute checking 15124ms",
      ...Array.from({ length: 20 }, (_, i) => `l${i}`),
    ];
    expect(outputTail(vitest.join("\n"), 2)).toBe("× preserves JSX attribute checking 15124ms\n…\nl18\nl19");
  });
});
