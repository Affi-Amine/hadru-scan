import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";

export const d4: ScanCheck = {
  id: "D4",
  category: "guardrails",
  risk: "high",
  title: t("Configuration Codex du projet sûre", "Codex project config safe"),
  rule: rule("E29"),
  async run(ctx) {
    const path = ".codex/config.toml";
    if (!ctx.files.exists(path))
      return notApplicable(t("Pas de .codex/config.toml", "No .codex/config.toml"));
    const text = (await ctx.read(path)) ?? "";
    const value = (key: string) => text.match(new RegExp(`^\\s*${key}\\s*=\\s*["']?([\\w-]+)`, "m"))?.[1];
    const fullAccess = value("sandbox_mode") === "danger-full-access";
    const never = value("approval_policy") === "never";
    const network = /^\s*network_access\s*=\s*true/m.test(text);
    const evidence = [
      ...(fullAccess ? [{ path, note: 'sandbox_mode = "danger-full-access"' }] : []),
      ...(never ? [{ path, note: 'approval_policy = "never"' }] : []),
      ...(network ? [{ path, note: "network_access = true" }] : []),
    ];
    if (fullAccess)
      return scored(0, {
        capsGradeAt: "C",
        evidence,
        summary: t("Codex sans bac à sable", "Codex with no sandbox"),
      });
    let score = 10;
    if (never) score -= 5;
    if (network) score -= 3;
    return scored(score, {
      evidence,
      summary: evidence.length
        ? t(`${evidence.length} point(s) à corriger`, `${evidence.length} issue(s)`)
        : t("Configuration sûre", "Safe config"),
    });
  },
};
