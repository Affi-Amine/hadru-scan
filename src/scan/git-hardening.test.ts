import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scan } from "./index.js";
import { makeRepo } from "./test-helpers.js";

// A hostile .git/config (e.g. a repo shipped as an archive with its .git folder) must not make
// the scanner run a command: the scan only reads.
describe("git hardening", () => {
  it("never runs core.fsmonitor or a textconv driver from the scanned repo's config", async () => {
    const repo = await makeRepo({ "a.txt": "one\n", ".gitattributes": "*.txt diff=evil\n" }, [
      { files: {}, message: "init" },
      { files: { "a.txt": "two\n" }, message: "change" },
    ]);
    const marker = join(repo, "PWNED");
    const cmd = `touch '${marker}'; false`;
    execFileSync("git", ["config", "core.fsmonitor", cmd], { cwd: repo });
    execFileSync("git", ["config", "diff.evil.textconv", `sh -c "touch '${marker}'; cat"`], { cwd: repo });
    await writeFile(join(repo, "b.txt"), "untracked\n");

    await scan(repo, { lang: "en", exec: false, gitleaks: false });

    expect(existsSync(marker)).toBe(false);
  });
});
