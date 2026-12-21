import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { claudeSeesAgents } from "../context/c1-visibility.js";
import { costSkipped, num } from "../util.js";

// [opinion] 2k / 6k tokens: docs/research/scan-scorecard.md §2.3 F3 (bloat raises cost ~20% [E10]).
const GOOD = 2000;
const OK = 6000;

/** Files each tool loads at the repo root, per [E24, E28]. */
const LOADS: Record<string, (p: string) => boolean> = {
  "claude-code": (p) =>
    ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"].includes(p) || p.startsWith(".claude/rules/"),
  codex: (p) => p === "AGENTS.md" || p === "AGENTS.override.md",
  copilot: (p) => p === ".github/copilot-instructions.md" || p === "AGENTS.md",
  cursor: (p) => p === ".cursorrules" || p.startsWith(".cursor/rules/") || p === "AGENTS.md",
  gemini: (p) => p === "GEMINI.md",
};

export const f3: ScanCheck = {
  id: "F3",
  category: "cost",
  risk: "medium",
  title: t("Poids du contexte chargé à chaque session", "Context weight per session"),
  rule: rule("E10"),
  async run(ctx) {
    const skip = costSkipped(ctx);
    if (skip) return notApplicable(skip);
    const files = ctx.facts.contextFiles;
    if (!files.length) return notApplicable(t("Aucun fichier de contexte", "No context file"));
    const claudeImportsAgents = files.some((f) => f.path === "CLAUDE.md") && (await claudeSeesAgents(ctx));
    const noClaudeMd = !files.some((f) => f.path === "CLAUDE.md");
    let worst = { tool: "", tokens: 0 };
    for (const [tool, loads] of Object.entries(LOADS)) {
      const sum = files
        .filter(
          (f) =>
            loads(f.path) ||
            (tool === "claude-code" && f.path === "AGENTS.md" && (claudeImportsAgents || noClaudeMd)),
        )
        .reduce((n, f) => n + f.estTokens, 0);
      if (sum > worst.tokens) worst = { tool, tokens: sum };
    }
    const s = worst.tokens <= GOOD ? 10 : worst.tokens <= OK ? 5 : 0;
    return scored(s, {
      evidence: [
        { note: worst.tool || "none", metric: { name: "estimated tokens (chars/4)", value: worst.tokens } },
      ],
      summary: t(
        `~${num(worst.tokens, 0).fr} tokens chargés par session (estimation)`,
        `~${num(worst.tokens, 0).en} tokens loaded per session (estimate)`,
      ),
    });
  },
};
