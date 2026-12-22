# hadru-scan

**How ready is your codebase for AI coding agents?** One command gives you an A–F grade, the weakest spots, and up to three fixes with the best gain for the effort.

```bash
npx hadru-scan .
```

![hadru-scan terminal summary](docs/assets/terminal.png)

It is **read-only and offline**. It reads files and git history only. It never runs repository code and never makes network calls.

## What you get

Each scan writes to `.hx/scans/<scanId>/` in the current directory, never inside the scanned repo:

```
scan.json            machine-readable findings, scores, evidence
scorecard.en.md      one-page scorecard (English)
scorecard.fr.md      one-page scorecard (French)
scorecard.*.html     with --format html  (--format pdf also prints PDFs with a local Chrome)
```

<img src="docs/assets/scorecard.png" alt="hadru-scan HTML scorecard for honojs/hono" width="720">

A full sample for [honojs/hono](https://github.com/honojs/hono) is in [`docs/sample/`](docs/sample/) ([Markdown](docs/sample/scorecard.en.md), [HTML](docs/sample/scorecard.en.html), [JSON](docs/sample/scan.json)).

Point it at a folder of repositories to get one portfolio summary, with one scorecard per repo.

From a clone, without installing anything globally:

```bash
pnpm install && pnpm build
node dist/cli/index.js ~/code/my-repo
```

## Use in CI

Fail the build when the grade drops below a threshold. CI output is plain text, with no colours.

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }        # the history checks need git history
- uses: actions/setup-node@v4
  with: { node-version: 22 }
- run: npx hadru-scan . --ci --min-grade C
```

## What it checks

41 deterministic checks in 6 weighted categories (rule pack `2026.10`):

| Category | Weight | Examples |
|---|---|---|
| **A · Verification loop** | 30 | tests exist and are runnable, documented commands, CI, type checking, lint, coverage |
| **B · Codebase legibility** | 15 | very large files, churn hotspots, long functions, monorepo layout, README, ADRs |
| **C · Agent context files** | 10 | `AGENTS.md` / `CLAUDE.md`: commands that don't exist, dead paths, conflicts, staleness, hidden content |
| **D · Guardrails & security** | 20 | committed secrets (built-in rules + gitleaks if installed), `.env` ignored, Claude Code / Codex permissions, MCP servers, hooks, CODEOWNERS, CI hijack risks |
| **E · AI use & governance** | 15 | written AI-use policy, scope, AI commit attribution, managed vs personal accounts |
| **F · Cost exposure** | 10 | context weight, spend controls, estimated yearly spend vs. a card limit |

Every finding has a **confidence** label (`measured`, `detected`, `inferred` or `declared`), the evidence (file and line), and a fix. A few risks cap the overall grade. For example, a committed live secret caps it at D. Secret values are never written to any output.

The scan is **deterministic**: the same commit with the same flags gives an identical `scan.json`, apart from timestamps.

## Options

```
--lang en|fr           language printed to stdout (both files are always written)
--out <dir>            results root (default .hx/scans)
--format md|html|pdf   extra report formats
--team-size <n>        developers for the cost section (default: estimated from git)
--usd-tnd <rate>       exchange rate for the cost section (TND display)
--answers <file>       facts a repo can't tell (AI billing, client clauses); see `hadru-scan init-answers`
--no-gitleaks          built-in secret rules only
--brand "Name,#hex"    white-label HTML/PDF, or --brand none
--ci                   plain output; exit 1 when the grade is below --min-grade
--min-grade A|B|C|D|F  threshold (default C with --ci); implies --ci; a portfolio uses its worst repo
--markdown             print the full Markdown scorecard instead of the summary
```

## Library use

```ts
import { scan } from "hadru-scan";
const report = await scan("/path/to/repo", { lang: "en", exec: false });
```

## Development

```bash
pnpm install
pnpm test        # 137 tests, real git fixture repos, no network
pnpm typecheck
pnpm lint
```

Node ≥ 20. Optional: [gitleaks](https://github.com/gitleaks/gitleaks) on `PATH` for broader secret detection (it runs offline with `--redact`).

## Roadmap

- **Dependency and supply-chain checks for agent-added packages.** Resolve dependencies to [purl](https://github.com/package-url/purl-spec). Check them against open package metadata: existence, origin, license and known vulnerabilities. Also flag names close to popular packages ("slopsquatting"). Emit SPDX / CycloneDX.
- Reading developer-machine agent settings (`~/.claude`, `~/.codex`, managed settings), aggregates only.

## License

Apache-2.0. See [LICENSE](LICENSE). Built by [Hadru](https://github.com/Affi-Amine), in Tunisia.
