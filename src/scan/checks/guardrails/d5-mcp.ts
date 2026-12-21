import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

// [opinion] −3 per issue: docs/research/scan-scorecard.md §2.3 D5.
const PENALTY = 3;

export const d5: ScanCheck = {
  id: "D5",
  category: "guardrails",
  risk: "high",
  title: t("Serveurs MCP déclarés proprement", "MCP servers declared safely"),
  rule: rule("E36"),
  async run(ctx) {
    const { servers, configs, unreadable } = ctx.facts.mcp;
    if (!configs.length && !unreadable.length)
      return notApplicable(t("Aucune configuration MCP", "No MCP config"));
    const evidence = [];
    for (const s of servers) {
      if (s.literalSecretsInEnv)
        evidence.push({ path: s.configPath, note: `${s.name}: ${s.literalSecretsInEnv} literal secret(s)` });
      if (!s.pinned) evidence.push({ path: s.configPath, note: `${s.name}: unpinned package` });
      if (s.transport === "http" || s.transport === "sse")
        evidence.push({ path: s.configPath, note: `${s.name}: remote server` });
    }
    for (const path of unreadable) evidence.push({ path, note: "unparsable config" });
    return scored(10 - PENALTY * evidence.length, {
      evidence,
      summary: t(
        `${servers.length} serveur(s), ${evidence.length} problème(s)`,
        `${servers.length} server(s), ${evidence.length} issue(s)`,
      ),
    });
  },
};
