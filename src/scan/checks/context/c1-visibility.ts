import type { AiTool } from "../../../core/index.js";
import { MISCASED_CONTEXT } from "../../detectors/context-files.js";
import { rule } from "../../rules.js";
import { type ScanCheck, type ScanContext, scored, t } from "../../types.js";

/** Which context files each tool reads at the repo root [E24, E25, E28]. */
const READS: Partial<Record<AiTool, (has: (p: string) => boolean) => boolean>> = {
  "claude-code": (has) =>
    has("CLAUDE.md") || has(".claude/CLAUDE.md") || has("CLAUDE.local.md") || has("AGENTS.md"),
  codex: (has) => has("AGENTS.md") || has("AGENTS.override.md"),
  copilot: (has) => has(".github/copilot-instructions.md") || has("AGENTS.md"),
  cursor: (has) => has(".cursorrules") || has(".cursor/rules") || has("AGENTS.md"),
  gemini: (has) => has("GEMINI.md") || has("AGENTS.md"),
  windsurf: (has) => has(".windsurfrules") || has("AGENTS.md"),
};

/** True when CLAUDE.md pulls in AGENTS.md (import or symlink), so Claude Code sees both [E24]. */
export async function claudeSeesAgents(ctx: ScanContext): Promise<boolean> {
  const claude = ctx.facts.contextFiles.find((f) => f.path === "CLAUDE.md");
  if (!claude) return true;
  if (/^\s*@\.?\/?AGENTS\.md\s*$/m.test(claude.text)) return true;
  const agents = ctx.facts.contextFiles.find((f) => f.path === "AGENTS.md");
  return !!agents && agents.text === claude.text; // symlink or verbatim copy
}

export const c1: ScanCheck = {
  id: "C1",
  category: "context",
  risk: "medium",
  title: t("Chaque outil IA voit un fichier de contexte", "Each AI tool in use can see a context file"),
  rule: rule("E24"),
  async run(ctx) {
    const files = ctx.facts.contextFiles.map((f) => f.path);
    if (!files.length)
      return scored(0, { summary: t("Aucun fichier de contexte", "No context file anywhere") });
    const has = (p: string) => files.includes(p) || files.some((f) => f.startsWith(`${p}/`));
    const evidence = [];
    const blind: string[] = [];
    for (const tool of ctx.facts.tools.map((x) => x.tool)) {
      const reads = READS[tool];
      if (reads && !reads(has)) blind.push(tool);
    }
    if (has("AGENTS.md") && has("CLAUDE.md") && !(await claudeSeesAgents(ctx))) {
      blind.push("claude-code (AGENTS.md)");
      evidence.push({ path: "CLAUDE.md", note: "does not import @AGENTS.md: Claude Code ignores AGENTS.md" });
    }
    for (const b of blind) evidence.push({ note: `blind: ${b}` });
    // Linux file systems (CI, containers, cloud agents) are case-sensitive: `Agents.md` is not `AGENTS.md`.
    for (const p of files.filter(MISCASED_CONTEXT).slice(0, 3))
      evidence.push({ path: p, note: "name case: tools look for AGENTS.md / CLAUDE.md / GEMINI.md exactly" });
    if (!blind.length)
      return scored(10, {
        evidence: files.slice(0, 5).map((path) => ({ path })),
        summary: t("Tous les outils ont un fichier", "Every tool has a file"),
      });
    return scored(5, {
      evidence,
      summary: t(`Outils sans contexte : ${blind.join(", ")}`, `Tools without context: ${blind.join(", ")}`),
    });
  },
};
