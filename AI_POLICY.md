# AI use policy

AI coding assistants (for example Claude Code) are allowed on this repository, under these rules:

1. **A human reviews every change** before it is merged. The human committer is responsible for it.
2. **Attribution is required.** Commits written with AI assistance carry a `Co-Authored-By:` trailer naming the assistant.
3. **No secrets or private data** go into prompts. Agents are denied reading `.env`, keys and certificates (`.claude/settings.json`).
4. **Agents do not push, publish or call the network** from this repo (deny rules in `.claude/settings.json`). Humans release.
5. **Tests are the gate.** `pnpm lint`, `pnpm typecheck` and `pnpm test` must pass, and CI enforces them.
6. The scanner itself contains **no generative AI**: all checks are deterministic code.
