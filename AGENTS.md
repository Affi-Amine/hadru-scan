# AGENTS.md

`hadru-scan`: an offline, deterministic scanner that grades a repo's readiness for AI coding agents.

## Commands
- `pnpm install`
- `pnpm test`: vitest, builds real git fixture repos in a temp dir, no network
- `pnpm typecheck`
- `pnpm lint` (Biome; `pnpm format` to fix formatting)
- `pnpm build`: emits `dist/`
- `pnpm scan <path>`: run the CLI from source

## Layout
- `src/scan/checks/<category>/`: one file per check (`a1-tests.ts` …), registered in `src/scan/checks/index.ts`
- `src/scan/detectors/`: facts shared by checks (CI, context files, git history, MCP, tools)
- `src/core/scan.ts`: zod schemas for the report (`ScanReport`, `ScanFinding`)
- `src/report/`: Markdown and HTML scorecards (EN + FR)
- `src/cli/`: the `hadru-scan` command

## Rules
- The scanner must stay read-only and offline: no network calls, never execute code from the scanned repo.
- Same commit + same flags → identical `scan.json` (apart from timestamps). No randomness, no clock-dependent scores.
- Never write a secret value to any output; use fingerprints.
- Every user-facing string is bilingual: `t(fr, en)`.
- A new check needs a test with a fixture repo (see `src/scan/test-helpers.ts`) and a cited source in its `rule`.
- See `AI_POLICY.md` for how AI assistants may contribute.
