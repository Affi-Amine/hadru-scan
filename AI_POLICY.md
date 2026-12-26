# AI use policy

AI coding assistants (for example Claude Code) are allowed on this repository, under these rules:

1. **A human reviews every change** before it is merged. The human committer is responsible for it.
2. **AI assistance is disclosed at the project level**, in this file. A large share of this codebase was written with AI assistance and reviewed by the maintainers. Commits are made in the human committer's name and do not carry per-commit AI trailers.
3. **No secrets or private data** go into prompts. Agents are denied reading `.env`, keys and certificates (`.claude/settings.json`).
4. **Agents do not push, publish or call the network** from this repo (deny rules in `.claude/settings.json`). Humans release.
5. **Tests are the gate.** `pnpm lint`, `pnpm typecheck` and `pnpm test` must pass, and CI enforces them.
6. The scanner itself contains **no generative AI**: all checks are deterministic code.
