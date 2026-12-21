import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { usesTool } from "../util.js";

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export const d3: ScanCheck = {
  id: "D3",
  category: "guardrails",
  risk: "high",
  title: t("Réglages Claude Code du projet sûrs", "Claude Code project settings safe"),
  rule: rule("E27"),
  async run(ctx) {
    const s = ctx.facts.claudeSettings;
    if (!s) {
      if (!usesTool(ctx, "claude-code"))
        return notApplicable(t("Claude Code non détecté", "Claude Code not detected"));
      return scored(5, {
        evidence: [{ path: ".claude/settings.json", note: "missing" }],
        summary: t(
          "Pas de .claude/settings.json : aucune règle deny",
          "No .claude/settings.json: no deny rules",
        ),
      });
    }
    const perms = (s.json.permissions ?? {}) as Record<string, unknown>;
    const deny = strings(perms.deny);
    const allow = strings(perms.allow);
    const bypass = perms.defaultMode === "bypassPermissions" || s.json.defaultMode === "bypassPermissions";
    const denyEnv = deny.some((d) => /^Read\(.*\.env/.test(d));
    const blanketBash = allow.some((a) => a === "Bash" || a === "Bash(*)" || a === "Bash(**)");
    const localCommitted =
      ctx.git.hasCommits && (await ctx.git.run(["ls-files", ".claude/settings.local.json"])).trim() !== "";
    const evidence = [
      ...(bypass ? [{ path: s.path, note: "defaultMode: bypassPermissions" }] : []),
      ...(!denyEnv ? [{ path: s.path, note: "no Read(**/.env) in permissions.deny" }] : []),
      ...(blanketBash ? [{ path: s.path, note: "blanket Bash allow" }] : []),
      ...(localCommitted
        ? [{ path: ".claude/settings.local.json", note: "committed (should be gitignored)" }]
        : []),
    ];
    if (bypass)
      return scored(0, {
        capsGradeAt: "C",
        evidence,
        summary: t("Le projet demande bypassPermissions", "Project asks for bypassPermissions"),
      });
    let score = 10;
    if (!denyEnv) score -= 5;
    if (blanketBash) score -= 5;
    if (localCommitted) score -= 3;
    return scored(score, {
      evidence,
      summary: evidence.length
        ? t(`${evidence.length} point(s) à corriger`, `${evidence.length} issue(s)`)
        : t("Réglages sûrs", "Safe settings"),
    });
  },
};
