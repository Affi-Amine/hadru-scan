# AI agent readiness: honojs/hono

`honojs/hono` @ `f740898` · scanned 2026-12-21 · hadru 0.1.0 · rules 2026.10 · offline, nothing sent

## Overall grade: D · 62/100

confidence: detected

> **This project is not yet ready for AI coding agents.** Weakest point (Agent context files): AI agents have no reliable guide to the project: they start blind.

## By category

| Category | Grade | Score | Weight | Confidence | In plain words |
| --- | --- | --- | --- | --- | --- |
| Verification loop | A | 94 | 30 | detected | Can the agent check its own work? |
| Codebase legibility | C | 72 | 15 | detected | Can the code be understood in small pieces? |
| Agent context files | F | 0 | 10 | detected | Do agents get an accurate project guide? |
| Guardrails & security | F | 54 | 20 | detected | Are secrets and risky actions protected? |
| AI use & governance | F | 40 | 15 | detected | Do written rules govern AI use? |
| Cost exposure | n/a | n/a | 10 | detected | Is AI spend estimated and capped? |

## AI tools found

| Tool | Files | AI commits (90 d) |
| --- | --- | --- |
| claude-code | — | 3 |
| cursor | — | 1 |

Commits with an AI marker: 2% (4/244, 90 days before the last commit).
Absence of evidence is not evidence of absence (attribution can be turned off).

## Estimated cost (TND/year)

Open-source repo (LICENSE + npm package (package.json); 32 authors in 90 days, 26 with a single commit): its 32 contributor(s) are not employees, so the TND exposure is not estimated and the category is n/a. Pass --team-size N to estimate it for your team.

Company card cap (foreign-currency payments): 10,000 TND/year (BCT Circ. 2016-09, to re-verify).
1 USD = 2.9911 TND (BCT via La Presse, 2026-10-22).

## Client governance

Scope: not declared (create `.hx/policy.yaml`)

ISO 27001 pointers for your auditor: A.5.23, A.8.4, A.8.28, A.8.12.

## What the scan can't see

A repo does not show personal AI accounts, paid subscriptions or client contract clauses. Answer these questions, then scan again:

1. How many developers are on the team?
2. Which AI tools are used, and how are they paid for?
3. Does any client contract restrict or regulate AI use?
4. May code or client data be sent to US AI providers?
5. Current monthly AI spend, if known (TND)?

`hadru scan init-answers` writes the template, then `hadru scan <repo> --answers answers.yaml`.

## Top 3 fixes

| # | Action | File | Effort | Gain |
| --- | --- | --- | --- | --- |
| 1 | **Declare the repo scope.** Create `.hx/policy.yaml` with `scope: client-restricted \| internal \| open-source` and commit it | `.hx/policy.yaml` | 0.1–0.25 h | +10 |
| 2 | **Give every tool a context file.** Write a facts-only AGENTS.md and a CLAUDE.md containing `@AGENTS.md`, then measure it: `hadru eval --variants baseline,current` | `AGENTS.md`, `CLAUDE.md` | 1–2 h | +11.1 |
| 3 | **Ignore .env and key files.** Add `.env*`, `*.pem`, `*.key` to .gitignore and untrack committed .env files | `.gitignore` | 0.25–0.5 h | +2.6 |

---

_Method: deterministic, offline, nothing sent. Weights v1 (opinion, not validated). Not a certification. Sources and dates: `scan.json` → `findings[].rule`._

## Appendix: every check

| Id | Check | Status | Score | Detail |
| --- | --- | --- | --- | --- |
| A1 | Test framework and test files | pass | 10 | 171 test files |
| A2 | One command each for test, build, lint | pass | 10 | test, build and lint defined |
| A3 | CI runs tests and lint on PRs | pass | 10 | Tests and lint on every PR · `.github/workflows/autofix.yml`, `.github/workflows/ci-adapters.yml` |
| A4 | Type checking enforced | pass | 10 | Strict TypeScript, checked in CI · `tsconfig.build.json`, `tsconfig.spec.json` |
| A5 | Linter and formatter, enforced in CI or pre-commit | pass | 10 | Configured and enforced · `adapters/deno/deno.json`, `adapters/netlify/deno.json` |
| A6 | Test suite speed (--exec) | n/a | n/a | Measured only with --exec |
| A7 | Coverage configured | pass | 10 | Coverage configured · `codecov.yml` |
| A8 | Reproducible agent environment | partial | 5 | Lockfile and pinned versions, no container · `.tool-versions`, `pnpm-lock.yaml` |
| B1 | Large files | partial | 5 | 18 files > 1,000 lines (4.3%) · `src/types.test.ts`, `src/jsx/dom/index.test.tsx` |
| B2 | Hotspots (churn × size) | n/a | n/a | Partial clone (blob:none): file history is not local and nothing is downloaded |
| B3 | Long functions | pass | 10 | 7 function(s) > 100 lines (1.4%, tests excluded, estimate) · `src/jsx/dom/render.ts`, `src/router/linear-router/router.ts` |
| B4 | Monorepo legibility (per-package docs) | pass | 10 | 9/9 packages documented |
| B5 | README with setup and run instructions | pass | 10 | README with commands · `README.md` |
| B6 | Decisions recorded | fail | 0 | No recorded decisions |
| B7 | Runtime versions not end-of-life | pass | 10 | Supported versions · `.tool-versions` |
| C1 | Each AI tool in use can see a context file | fail | 0 | No context file anywhere |
| C2 | Commands in context files exist | n/a | n/a | No context file |
| C3 | Paths referenced exist | n/a | n/a | No context file |
| C4 | Length within vendor guidance | n/a | n/a | No context file |
| C5 | Facts over invented rules | n/a | n/a | No context file |
| C6 | No conflicts between files | n/a | n/a | No context file |
| C7 | Context files are fresh | n/a | n/a | No context file |
| C8 | Not an unedited AI-generated file | n/a | n/a | No context file |
| C9 | No hidden or injected content | n/a | n/a | No context file |
| D1 | No secrets in tree or history | pass | 10 | No secret in the tree (history not read: partial clone) · gitleaks not installed: built-in rules only |
| D2 | `.env` and key files ignored | partial | 5 | .env ignored, not *.pem/*.key · `.gitignore` |
| D3 | Claude Code project settings safe | partial | 5 | No .claude/settings.json: no deny rules · `.claude/settings.json` |
| D4 | Codex project config safe | n/a | n/a | No .codex/config.toml |
| D5 | MCP servers declared safely | n/a | n/a | No MCP config |
| D6 | Hooks enforce what text only asks | fail | 0 | No blocking hook or secret scan |
| D7 | AI agent config files are owned | n/a | n/a | No AI config |
| D8 | CI agents can't be hijacked | n/a | n/a | No AI agent in CI |
| D9 | AI ignore/exclusion files | fail | 0 | 0/2 tools with exclusions · `.cursorignore`, `.claude/settings.json` |
| E3 | Written AI policy in repo | pass | 10 | AI section in docs/CONTRIBUTING.md · `docs/CONTRIBUTING.md` |
| E4 | Repo scope declared (.hx/policy.yaml) | fail | 0 | Scope not declared |
| E5 | Scope respected | n/a | n/a | Scope not declared |
| E6 | Attribution policy consistent | n/a | n/a | No attribution rule |
| E7 | Org-managed settings (--machine) | n/a | n/a | Needs --machine (not available yet) |
| F3 | Context weight per session | n/a | n/a | Open-source repo (LICENSE + npm package (package.json)): contributors are not staff. Pass --team-size N to estimate |
| F4 | Spend controls present | n/a | n/a | Open-source repo (LICENSE + npm package (package.json)): contributors are not staff. Pass --team-size N to estimate |
| F5 | Estimated annual exposure vs card cap | n/a | n/a | Open-source repo (LICENSE + npm package (package.json)): contributors are not staff. Pass --team-size N to estimate |
