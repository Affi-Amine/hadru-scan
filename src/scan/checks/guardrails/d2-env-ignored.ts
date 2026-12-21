import { patternLines } from "../../glob.js";
import { rule } from "../../rules.js";
import { isEnvFile, TEST_OR_FIXTURE_PATH } from "../../secrets.js";
import { type ScanCheck, scored, t } from "../../types.js";

const EXAMPLE = /\.(example|sample|template|dist|defaults?)$/i;

export const d2: ScanCheck = {
  id: "D2",
  category: "guardrails",
  risk: "high",
  title: t("`.env` et clés ignorés par git", "`.env` and key files ignored"),
  rule: rule("E33"),
  async run(ctx) {
    const lines = patternLines((await ctx.read(".gitignore")) ?? "");
    const coversEnv = lines.some((l) => /^\/?\*?\*?\/?\.env(\*|\.\*)?$|^\*\.env$/.test(l));
    const coversKeys = lines.some((l) => /\*\.(pem|key|p12|pfx)$/.test(l));
    // Committed .env files: tracked files only, not untracked ones on disk.
    const tracked = ctx.git.hasCommits ? (await ctx.git.run(["ls-files", "-z"])).split("\0") : [];
    const envFiles = tracked.filter((p) => isEnvFile(p) && !EXAMPLE.test(p));
    // A .env under tests/ or fixtures/ is test input (e.g. a loader's test data); D1 still scans its values.
    const committed = envFiles.filter((p) => !TEST_OR_FIXTURE_PATH.test(p));
    const fixtures = envFiles.filter((p) => TEST_OR_FIXTURE_PATH.test(p));
    const evidence = [
      {
        path: ".gitignore",
        note: `.env ${coversEnv ? "ignored" : "NOT ignored"}, *.pem/*.key ${coversKeys ? "ignored" : "NOT ignored"}`,
      },
      ...committed.map((path) => ({ path, note: "committed .env file" })),
      ...fixtures.slice(0, 3).map((path) => ({ path, note: "test fixture .env, not counted" })),
    ];
    if (committed.length)
      return scored(0, { evidence, summary: t("Fichier .env commité", "A .env file is committed") });
    if (coversEnv && coversKeys)
      return scored(10, { evidence, summary: t(".env et clés ignorés", ".env and keys ignored") });
    if (coversEnv)
      return scored(5, {
        evidence,
        summary: t(".env ignoré, pas *.pem/*.key", ".env ignored, not *.pem/*.key"),
      });
    return scored(0, { evidence, summary: t(".env n'est pas ignoré", ".env is not ignored") });
  },
};
