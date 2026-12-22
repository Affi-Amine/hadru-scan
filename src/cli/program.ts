import { Command, Option } from "commander";
import { ConfigError } from "../core/index.js";
import { HX_VERSION } from "../scan/index.js";
import { isoDate, positiveInt, positiveNumber } from "./options.js";
import { initAnswersCommand, parseBrand, scanCommand } from "./scan.js";

export function buildProgram(): Command {
  const program = new Command()
    .name("hadru-scan")
    .description(
      "Score a repo's readiness for AI coding agents: one-page scorecard (FR + EN) and scan.json. Read-only and offline.",
    )
    .version(HX_VERSION)
    .argument("<path>", "repo to scan, or a folder of repos (portfolio summary)")
    .addOption(
      new Option("--lang <lang>", "language printed to stdout (both are written)")
        .choices(["en", "fr"])
        .default("en"),
    )
    .option("--out <dir>", "results root; each scan goes to <dir>/<scanId>", ".hx/scans")
    .option(
      "--usd-tnd <rate>",
      "USD→TND rate for cost estimates (default: BCT 2.9911, 2026-10-22)",
      positiveNumber,
    )
    .option("--rate-date <date>", "date of the --usd-tnd rate (default: today)", isoDate)
    .option(
      "--team-size <n>",
      "developers for the cost section (default: estimated from git authors with >= 3 commits in 90 days)",
      positiveInt,
    )
    .option(
      "--no-gitleaks",
      "secret checks use the built-in rules only (default: also run gitleaks when on PATH)",
    )
    .option(
      "--answers <file>",
      "answers the repo can't give (team size, AI billing, client clauses); see `init-answers`",
    )
    .addOption(
      new Option("--format <format>", "report format besides scan.json and Markdown")
        .choices(["md", "html", "pdf"])
        .default("md"),
    )
    .option(
      "--brand <name[,#rrggbb]|none>",
      'HTML/PDF branding: default Hadru; "Name,#rrggbb" for white-label; "none" for a neutral report',
      parseBrand,
    )
    .option("--ci", "CI mode: plain output, exit 1 when the grade is below --min-grade", false)
    .addOption(
      new Option("--min-grade <grade>", "fail below this grade (default with --ci: C); implies --ci").choices(
        ["A", "B", "C", "D", "F"],
      ),
    )
    .option("--markdown", "print the Markdown scorecard instead of the summary", false)
    .addHelpText(
      "after",
      `
Examples:
  npx hadru-scan .                read-only, offline; writes .hx/scans/<scanId>/
  hadru-scan . --ci --min-grade B fail the build below B
  hadru-scan ~/work               one row per repo found in ~/work
  hadru-scan . --team-size 8      cost for 8 developers instead of the git estimate
  hadru-scan init-answers         write answers.yaml (questions the repo can't answer)
  hadru-scan . --answers answers.yaml --format html
  hadru-scan . --format html --brand none                   neutral, no brand

The scanner reads files and git history only. It never runs repo code and makes no network calls.`,
    )
    .action(scanCommand);

  program
    .command("init-answers")
    .description("Write a commented FR/EN answers template for `--answers`")
    .argument("[file]", "where to write it", "answers.yaml")
    .option("--force", "overwrite an existing file", false)
    .action(initAnswersCommand);

  return program;
}

export async function main(argv = process.argv): Promise<void> {
  try {
    await buildProgram().parseAsync(argv);
  } catch (err) {
    const msg =
      err instanceof ConfigError ? err.message : `error: ${err instanceof Error ? err.message : err}`;
    console.error(msg);
    process.exitCode = 1;
  }
}
