import type { Evidence } from "../../../core/index.js";
import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { usesTool } from "../util.js";

export const d9: ScanCheck = {
  id: "D9",
  category: "guardrails",
  risk: "low",
  title: t("Fichiers d'exclusion IA", "AI ignore/exclusion files"),
  rule: rule("E38"),
  async run(ctx) {
    const wanted: { tool: string; ok: boolean; path: string }[] = [];
    if (usesTool(ctx, "cursor"))
      wanted.push({ tool: "cursor", ok: ctx.files.exists(".cursorignore"), path: ".cursorignore" });
    if (usesTool(ctx, "gemini"))
      wanted.push({
        tool: "gemini",
        ok: ctx.files.exists(".geminiignore") || ctx.files.exists(".aiexclude"),
        path: ".geminiignore",
      });
    if (usesTool(ctx, "aider"))
      wanted.push({ tool: "aider", ok: ctx.files.exists(".aiderignore"), path: ".aiderignore" });
    if (usesTool(ctx, "claude-code")) {
      const deny = ((ctx.facts.claudeSettings?.json.permissions as { deny?: unknown } | undefined)?.deny ??
        []) as unknown[];
      wanted.push({
        tool: "claude-code",
        ok: deny.some((d) => typeof d === "string" && d.startsWith("Read(")),
        path: ".claude/settings.json",
      });
    }
    const copilot = usesTool(ctx, "copilot");
    if (!wanted.length)
      return notApplicable(
        copilot
          ? t(
              "Copilot : exclusion réglée dans GitHub, demandez à votre admin",
              "Copilot: exclusion is set in GitHub settings, ask your admin",
            )
          : t("Aucun outil concerné", "No tool concerned"),
      );
    const ok = wanted.filter((w) => w.ok).length;
    const evidence: Evidence[] = wanted
      .filter((w) => !w.ok)
      .map((w) => ({ path: w.path, note: `${w.tool}: no exclusion` }));
    if (copilot)
      evidence.push({ note: "copilot: content exclusion lives in GitHub settings (not visible offline)" });
    return scored(ok === wanted.length ? 10 : ok ? 5 : 0, {
      evidence,
      summary: t(
        `${ok}/${wanted.length} outils avec exclusions`,
        `${ok}/${wanted.length} tools with exclusions`,
      ),
    });
  },
};
