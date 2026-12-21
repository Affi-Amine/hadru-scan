import { rule } from "../../rules.js";
import { notApplicable, type ScanCheck, scored, t } from "../../types.js";
import { README } from "./b5-readme.js";

export const b4: ScanCheck = {
  id: "B4",
  category: "legibility",
  risk: "low",
  title: t("Monorepo lisible (doc par paquet)", "Monorepo legibility (per-package docs)"),
  rule: rule("E4"),
  async run(ctx) {
    const ws = ctx.manifests.workspace;
    if (!ws?.packageDirs.length) return notApplicable(t("Dépôt mono-paquet", "Single-package repo"));
    const documented = ws.packageDirs.filter(
      (d) =>
        ["AGENTS.md", "CLAUDE.md"].some((f) => ctx.files.exists(`${d}/${f}`)) ||
        ctx.files.all.some((p) => p.startsWith(`${d}/`) && README.test(p.slice(d.length + 1))),
    );
    const missing = ws.packageDirs.filter((d) => !documented.includes(d));
    const evidence = [
      { note: ws.tool },
      ...missing.slice(0, 5).map((path) => ({ path, note: "no README/AGENTS.md" })),
    ];
    const summary = t(
      `${documented.length}/${ws.packageDirs.length} paquets documentés`,
      `${documented.length}/${ws.packageDirs.length} packages documented`,
    );
    const s = missing.length === 0 ? 10 : documented.length ? 5 : 0;
    return scored(s, { evidence, summary });
  },
};
