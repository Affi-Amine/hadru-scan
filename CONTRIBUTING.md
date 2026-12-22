# Contributing to hadru-scan

Thanks for helping. The most useful contribution is a report of a wrong finding.

## Report a wrong finding

Open an issue with:

- the check id (for example `C2` or `D5`), from the scorecard or `scan.json`
- what the scan said and what is actually true
- the repo, if it is public, or a minimal file layout that reproduces it

## Propose a check

Open an issue before writing code. Say what an agent gets wrong without it, how to detect it from files and git history alone, and what evidence the finding would show. Checks must stay offline, read-only and deterministic: no network, no LLM, no running the scanned repo's code.

## Develop

Requires Node ≥ 20 and pnpm.

```bash
pnpm install
pnpm test            # vitest, builds real git fixture repos, no network
pnpm typecheck
pnpm lint            # biome
pnpm docs:checks     # regenerate docs/checks.md after changing a check
```

- Write the failing test first. Tests use real temporary git repos, not mocks.
- `docs/checks.md` is generated. A test fails if it drifts from the code.
- Keep each pull request to one change, with a clear message.

## License

By contributing, you agree that your contribution is licensed under Apache-2.0.
