# hadru-scan

[![npm](https://img.shields.io/npm/v/hadru-scan.svg)](https://www.npmjs.com/package/hadru-scan)
[![CI](https://github.com/Affi-Amine/hadru-scan/actions/workflows/ci.yml/badge.svg)](https://github.com/Affi-Amine/hadru-scan/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](https://github.com/Affi-Amine/hadru-scan/blob/main/LICENSE)
[![Node ≥ 20](https://img.shields.io/badge/node-%E2%89%A520-339933.svg)](https://github.com/Affi-Amine/hadru-scan/blob/main/package.json)

**Grade your repo for AI coding agents, offline.** hadru-scan reads your files and git history and tells you what Claude Code, Copilot, Cursor or Codex will trip over. Each finding comes with the file and line it read, and you get the three fixes worth doing first.

```bash
npx hadru-scan .
```

![hadru-scan grading honojs/hono: D, 62/100, with the top three fixes](https://raw.githubusercontent.com/Affi-Amine/hadru-scan/main/docs/assets/terminal.png)

It never runs your code and sends nothing anywhere. The same commit always gives the same `scan.json`. A scan of [honojs/hono](https://github.com/honojs/hono) takes 0.8 s.

<details>
<summary>The same output as text</summary>

```text
hadru-scan  honojs/hono @ f740898                 offline · nothing sent

  D   62/100   This project is not yet ready for AI coding agents.
────────────────────────────────────────────────────────────────────────
 Verification loop      █████████░   94  A
 Codebase legibility    ███████░░░   72  C
 Agent context files    ░░░░░░░░░░    0  F
 Guardrails & security  █████░░░░░   54  F
 AI use & governance    ████░░░░░░   40  F
 Cost exposure          ░░░░░░░░░░  n/a

 Top fixes
 1 Declare the repo scope                            6–15 min  +10
 2 Give every tool a context file                       1–2 h  +11.1
 3 Ignore .env and key files                        15–30 min  +2.6

 Full report →
 .hx/scans/20261222-102055-honojs-hono
```

</details>

## Why agents struggle in repos that look fine

An agent works in a loop: it reads your instructions, changes the code, runs your checks and tries again. That loop breaks in places a human reviewer rarely looks:

- `CLAUDE.md` tells the agent to run `npm run test:unit`, a script that was later renamed. The agent fails, guesses, and spends tokens finding out.
- `AGENTS.md` points to `src/server/`, which has since moved to `apps/api/`.
- Nothing stops the agent from reading `.env`, and nothing in CI would catch the secret it pastes into a commit.
- `.claude/settings.json` allows every shell command, or an MCP server installs an unpinned package each time it starts.

hadru-scan checks for these problems, and for the basics an agent needs to verify its own work: tests, one command per task, CI, types and lint.

## What you get

Each scan writes to `.hx/scans/<scanId>/` in the current directory, never inside the scanned repo:

```
scan.json            every finding, with evidence, confidence and score
scorecard.en.md      one-page scorecard (English)
scorecard.fr.md      one-page scorecard (French)
scorecard.*.html     with --format html  (--format pdf also prints PDFs with a local Chrome)
```

<img src="https://raw.githubusercontent.com/Affi-Amine/hadru-scan/main/docs/assets/scorecard.png" alt="hadru-scan HTML scorecard for honojs/hono" width="720">

The full Hono report is in [`docs/sample/`](https://github.com/Affi-Amine/hadru-scan/tree/main/docs/sample) ([Markdown](https://github.com/Affi-Amine/hadru-scan/blob/main/docs/sample/scorecard.en.md), [HTML](https://github.com/Affi-Amine/hadru-scan/blob/main/docs/sample/scorecard.en.html), [JSON](https://github.com/Affi-Amine/hadru-scan/blob/main/docs/sample/scan.json)). Point hadru-scan at a folder of repositories and you get one portfolio summary, plus a scorecard for each repo.

## What it checks

There are 41 checks in 6 weighted categories. [docs/checks.md](https://github.com/Affi-Amine/hadru-scan/blob/main/docs/checks.md) explains the scoring and the grade caps, and lists every check with its source.

| Category | Weight | What it looks at |
|---|---|---|
| A · Verification loop | 30 | tests exist and run, one command per task, CI on every PR, types, lint, coverage |
| B · Codebase legibility | 15 | very large files, churn hotspots, long functions, monorepo layout, README, decision records |
| C · Agent context files | 10 | `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, Copilot and Cursor rules: dead commands, dead paths, conflicts, staleness, hidden content |
| D · Guardrails & security | 20 | committed secrets (tree and history), `.env` ignored, Claude Code and Codex permissions, MCP servers, hooks, CODEOWNERS, CI hijack risks |
| E · AI use & governance | 15 | written AI-use policy, declared repo scope, AI commit attribution, managed vs personal accounts |
| F · Cost exposure | 10 | context weight, spend controls, estimated yearly spend |

Every finding states how sure the scan is: `measured`, `detected`, `inferred` or `declared`. A few findings cap the grade whatever the score. For example, a committed high-confidence secret caps it at D.

## Use in CI

Fail the build when the grade drops below a threshold. In CI the output is plain text.

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0              # the history checks need git history
- uses: actions/setup-node@v4
  with:
    node-version: 22
- run: npx hadru-scan . --ci --min-grade C --format html
- uses: actions/upload-artifact@v4
  if: always()
  with:
    name: hadru-scan-report
    path: .hx/scans/
```

The command exits with `1` when the grade is below `--min-grade` (default `C`) or when the scan fails, and `0` otherwise. When you scan a folder of repos, the worst grade counts.

## Privacy and safety

**Does it send my code anywhere?** No. hadru-scan makes no network calls: there is no telemetry, no API and no LLM. Results stay in `.hx/scans/` on your machine.

**Does it run my code?** No. It reads files and runs read-only `git` commands. A repo's own `.git/config` can tell git to run a command, through `core.fsmonitor`, hooks, or external diff and textconv drivers. hadru-scan turns all of these off on every git call, so a hostile `.git` folder can't make a scan execute anything. A test covers this.

**Does it run anything else?** If [gitleaks](https://github.com/gitleaks/gitleaks) is on your `PATH`, hadru-scan runs it offline with `--redact` to catch more secrets, and gives it the same git protections. `--no-gitleaks` turns this off. `--format pdf` opens the HTML report in your local Chrome to print it. No output ever contains a secret value.

**Is the grade an AI opinion?** No. Every check is plain code. Scan the same commit twice and `diff` the two `scan.json` files: only the timestamps differ.

## How it compares

| | hadru-scan | [OpenSSF Scorecard](https://github.com/ossf/scorecard) | [kodus agent-readiness](https://github.com/kodustech/agent-readiness) |
|---|---|---|---|
| Question it answers | Can AI agents work safely and well in this repo? | Is this project's supply chain safe to depend on? | How mature is this repo for agents (levels 1–5)? |
| Checks what context files say (commands, paths, conflicts) | Yes | No | Checks that they exist |
| Agent guardrails (Claude Code and Codex permissions, MCP servers, agent hooks) | Yes | No | No |
| Offline, no account, no LLM | Yes | Uses the GitHub API with a token | Local by default; the optional `--ai` mode sends content to an LLM API |
| Output | A–F grade, top 3 fixes, EN/FR Markdown, HTML, PDF, JSON | 0–10 per check, JSON | Maturity level, web dashboard, JSON |

Scorecard and hadru-scan answer different questions, so you can run both. If you write an `AGENTS.md` by hand, keep doing it: it is one of the fixes hadru-scan suggests, and hadru-scan then checks that the file stays true as the code changes.

## Limitations

- The checks are heuristics, so they produce some false positives and false negatives. When you hit one, please [open an issue](https://github.com/Affi-Amine/hadru-scan/issues) with the check id.
- The weights are a documented opinion (v1). They haven't yet been calibrated against measured agent results.
- It doesn't review code quality, and it isn't a security audit.
- The cost section estimates spend in Tunisian dinars (TND) against a Tunisian company-card limit, because the first users are Tunisian teams. Other currencies are on the roadmap.
- Checks that would need to run your tests or read developer machines report `n/a`.

## Install

```bash
npx hadru-scan .                 # no install, Node ≥ 20
npm install -g hadru-scan        # global: then run `hadru-scan .`
pnpm dlx hadru-scan .            # with pnpm

# from source
git clone https://github.com/Affi-Amine/hadru-scan && cd hadru-scan
pnpm install && pnpm build && node dist/cli/index.js ~/code/my-repo
```

## Options

```
--lang en|fr           language printed to stdout (both files are always written)
--out <dir>            results root (default .hx/scans)
--format md|html|pdf   extra report formats
--ci                   plain output; exit 1 when the grade is below --min-grade
--min-grade A|B|C|D|F  threshold (default C with --ci); implies --ci; a portfolio uses its worst repo
--markdown             print the full Markdown scorecard instead of the summary
--team-size <n>        developers for the cost section (default: estimated from git)
--usd-tnd <rate>       exchange rate for the cost section
--answers <file>       facts a repo can't show (AI billing, client clauses); see `hadru-scan init-answers`
--no-gitleaks          built-in secret rules only
--brand "Name,#hex"    white-label HTML/PDF, or --brand none
```

As a library:

```ts
import { scan } from "hadru-scan";
const report = await scan("/path/to/repo", { lang: "en", exec: false });
```

## Contributing

Issues and pull requests are welcome. Wrong findings are the most useful reports: include the check id and, if you can, the repo. Proposals for new checks are welcome too. See [CONTRIBUTING.md](https://github.com/Affi-Amine/hadru-scan/blob/main/CONTRIBUTING.md). To report a security issue privately, see [SECURITY.md](https://github.com/Affi-Amine/hadru-scan/blob/main/SECURITY.md).

```bash
pnpm install
pnpm test        # real git fixture repos, no network
pnpm typecheck && pnpm lint
```

## Roadmap

Full roadmap: [ROADMAP.md](https://github.com/Affi-Amine/hadru-scan/blob/main/ROADMAP.md).

- **Checks for the dependencies agents add.** Resolve each dependency to a [purl](https://github.com/package-url/purl-spec) and check it against open package metadata: does it exist, where does it come from, what license, any known vulnerabilities, and is its name suspiciously close to a popular package ("slopsquatting"). Output SPDX and CycloneDX.
- Other currencies in the cost section.
- Reading agent settings on developer machines (`~/.claude`, `~/.codex`, managed settings), as aggregates only.

## License

Apache-2.0. See [LICENSE](https://github.com/Affi-Amine/hadru-scan/blob/main/LICENSE). Built by Hadru, in Tunisia.
