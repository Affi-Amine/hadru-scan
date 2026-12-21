import type { Bilingual, Fix, ScanFinding } from "../core/index.js";
import { pointsIfFixed } from "./score.js";
import { t } from "./types.js";

interface FixDraft {
  title: Bilingual;
  action: Bilingual;
  paths: string[];
  effortHours: [number, number];
  measureWithEval?: boolean;
}

type FixFactory = (f: ScanFinding) => FixDraft;

const firstPath = (f: ScanFinding, fallback: string) => f.evidence.find((e) => e.path)?.path ?? fallback;
const paths = (f: ScanFinding, fallback: string[]) => {
  const ps = [...new Set(f.evidence.map((e) => e.path).filter((p): p is string => !!p))];
  return ps.length ? ps.slice(0, 3) : fallback;
};
const count = (f: ScanFinding) => f.evidence.filter((e) => e.path && e.line).length || f.evidence.length;

/**
 * Fix catalog keyed by check id: verb + object + location. Effort ranges in hours are [opinion]
 * (docs/research/scan-scorecard.md recommendation 6); points are recomputed by the scorer.
 */
export const FIX_CATALOG: Record<string, FixFactory> = {
  A1: (f) => ({
    title: t("Ajouter des tests là où il n'y en a pas", "Add tests where there are none"),
    action: t(
      "Ajouter un framework de test et un premier test par paquet",
      "Add a test framework and a first test per package",
    ),
    paths: paths(f, ["package.json"]),
    effortHours: [4, 16],
  }),
  A2: () => ({
    title: t("Définir les commandes test, build et lint", "Define test, build and lint commands"),
    action: t(
      "Ajouter les scripts manquants `test`, `build`, `lint` dans package.json (ou Makefile)",
      "Add the missing `test`, `build`, `lint` scripts to package.json (or Makefile)",
    ),
    paths: ["package.json"],
    effortHours: [0.5, 1],
  }),
  A3: () => ({
    title: t("Faire tourner tests + lint en CI sur chaque PR", "Run tests + lint in CI on every PR"),
    action: t(
      "Créer un workflow `on: pull_request` qui lance les commandes de test et de lint",
      "Add an `on: pull_request` workflow that runs the test and lint commands",
    ),
    paths: [".github/workflows/ci.yml"],
    effortHours: [1, 2],
  }),
  A4: () => ({
    title: t("Activer le typage strict et le vérifier en CI", "Turn on strict typing and check it in CI"),
    action: t(
      'Mettre `"strict": true` dans tsconfig.json et lancer `tsc --noEmit` en CI',
      'Set `"strict": true` in tsconfig.json and run `tsc --noEmit` in CI',
    ),
    paths: ["tsconfig.json"],
    effortHours: [2, 8],
  }),
  A5: () => ({
    title: t("Appliquer le linter automatiquement", "Enforce the linter automatically"),
    action: t(
      "Lancer le linter en CI ou dans un hook pre-commit",
      "Run the linter in CI or a pre-commit hook",
    ),
    paths: [".github/workflows/ci.yml"],
    effortHours: [0.5, 1],
  }),
  A6: (f) => ({
    title: t("Réparer ou accélérer la suite de tests", "Fix or speed up the test suite"),
    action: t(
      `Faire passer \`${f.evidence[0]?.note ?? "test"}\` en moins de 5 min`,
      `Make \`${f.evidence[0]?.note ?? "test"}\` pass in under 5 min`,
    ),
    paths: ["package.json"],
    effortHours: [4, 16],
  }),
  A7: () => ({
    title: t("Mesurer la couverture", "Measure coverage"),
    action: t(
      "Activer la couverture du framework de test (ex. `vitest --coverage`, `pytest-cov`)",
      "Turn on the test framework's coverage (e.g. `vitest --coverage`, `pytest-cov`)",
    ),
    paths: ["package.json"],
    effortHours: [0.5, 1],
  }),
  A8: () => ({
    title: t("Rendre l'environnement reproductible", "Make the environment reproducible"),
    action: t(
      "Ajouter `.devcontainer/devcontainer.json`, figer les versions (`.nvmrc`) et commiter le lockfile",
      "Add `.devcontainer/devcontainer.json`, pin versions (`.nvmrc`) and commit the lockfile",
    ),
    paths: [".devcontainer/devcontainer.json"],
    effortHours: [1, 3],
  }),
  B1: (f) => ({
    title: t("Découper les plus gros fichiers", "Split the largest files"),
    action: t(
      `Découper ${firstPath(f, "les fichiers > 1 000 lignes")} en modules plus petits`,
      `Split ${firstPath(f, "files over 1,000 lines")} into smaller modules`,
    ),
    paths: paths(f, []),
    effortHours: [8, 24],
  }),
  B2: (f) => ({
    title: t("Refactorer les points chauds", "Refactor the hotspots"),
    action: t(
      `Découper ${firstPath(f, "les points chauds")}, le gros fichier le plus modifié`,
      `Split ${firstPath(f, "the hotspots")}, the most-changed large file`,
    ),
    paths: paths(f, []),
    effortHours: [8, 24],
  }),
  B3: (f) => ({
    title: t("Découper les fonctions les plus longues", "Split the longest functions"),
    action: t(
      `Découper les fonctions > 100 lignes de ${firstPath(f, "ce dépôt")} en fonctions plus petites`,
      `Split the functions over 100 lines in ${firstPath(f, "this repo")} into smaller ones`,
    ),
    paths: paths(f, []),
    effortHours: [4, 16],
  }),
  B4: () => ({
    title: t("Documenter chaque paquet", "Document each package"),
    action: t(
      "Ajouter un README.md court (rôle, commandes) dans chaque paquet",
      "Add a short README.md (purpose, commands) to each package",
    ),
    paths: [],
    effortHours: [1, 3],
  }),
  B5: () => ({
    title: t("Compléter le README", "Complete the README"),
    action: t(
      "Ajouter au README un bloc de code avec installation, test et build",
      "Add a code block with install, test and build to the README",
    ),
    paths: ["README.md"],
    effortHours: [0.5, 1],
  }),
  B6: () => ({
    title: t("Écrire les décisions d'architecture", "Record architecture decisions"),
    action: t(
      "Créer `docs/adr/` avec les 3 décisions qui surprennent un nouveau venu",
      "Create `docs/adr/` with the 3 decisions that surprise newcomers",
    ),
    paths: ["docs/adr/"],
    effortHours: [1, 2],
  }),
  B7: (f) => ({
    title: t("Passer à une version maintenue", "Move to a supported runtime"),
    action: t(
      `Mettre à jour la version déclarée dans ${firstPath(f, ".nvmrc")}`,
      `Upgrade the version declared in ${firstPath(f, ".nvmrc")}`,
    ),
    paths: paths(f, [".nvmrc"]),
    effortHours: [2, 8],
  }),
  C1: () => ({
    title: t("Donner un fichier de contexte à chaque outil", "Give every tool a context file"),
    action: t(
      "Écrire un AGENTS.md factuel et un CLAUDE.md contenant `@AGENTS.md`",
      "Write a facts-only AGENTS.md and a CLAUDE.md containing `@AGENTS.md`",
    ),
    paths: ["AGENTS.md", "CLAUDE.md"],
    effortHours: [1, 2],
    measureWithEval: true,
  }),
  C2: (f) => ({
    title: t(`Corriger ${count(f)} commande(s) morte(s)`, `Fix ${count(f)} dead command(s)`),
    action: t(
      `Corriger les commandes introuvables dans ${firstPath(f, "AGENTS.md")}`,
      `Fix the commands that don't exist in ${firstPath(f, "AGENTS.md")}`,
    ),
    paths: paths(f, ["AGENTS.md"]),
    effortHours: [0.5, 1],
    measureWithEval: true,
  }),
  C3: (f) => ({
    title: t(`Corriger ${count(f)} chemin(s) mort(s)`, `Fix ${count(f)} dead path(s)`),
    action: t(
      `Corriger les chemins inexistants dans ${firstPath(f, "AGENTS.md")}`,
      `Fix the paths that don't exist in ${firstPath(f, "AGENTS.md")}`,
    ),
    paths: paths(f, ["AGENTS.md"]),
    effortHours: [0.5, 1],
    measureWithEval: true,
  }),
  C4: (f) => ({
    title: t("Raccourcir le fichier de contexte", "Shorten the context file"),
    action: t(
      `Ramener ${firstPath(f, "AGENTS.md")} sous 150 lignes (faits seulement)`,
      `Cut ${firstPath(f, "AGENTS.md")} below 150 lines (facts only)`,
    ),
    paths: paths(f, ["AGENTS.md"]),
    effortHours: [1, 2],
    measureWithEval: true,
  }),
  C5: () => ({
    title: t("Remplacer les règles par des faits", "Replace rules with facts"),
    action: t(
      "Retirer les consignes génériques et l'arborescence ; garder commandes, chemins, versions",
      "Drop generic rules and tree dumps; keep commands, paths, versions",
    ),
    paths: ["AGENTS.md"],
    effortHours: [1, 2],
    measureWithEval: true,
  }),
  C6: (f) => ({
    title: t(`Résoudre ${f.evidence.length} contradiction(s)`, `Resolve ${f.evidence.length} conflict(s)`),
    action: t(
      "Garder une seule source (AGENTS.md) et importer-la depuis les autres fichiers",
      "Keep one source (AGENTS.md) and import it from the other files",
    ),
    paths: paths(f, ["AGENTS.md", "CLAUDE.md"]),
    effortHours: [0.5, 1],
    measureWithEval: true,
  }),
  C7: (f) => ({
    title: t("Mettre à jour le fichier de contexte", "Refresh the context file"),
    action: t(
      `Relire ${firstPath(f, "AGENTS.md")} face au code actuel`,
      `Check ${firstPath(f, "AGENTS.md")} against today's code`,
    ),
    paths: paths(f, ["AGENTS.md"]),
    effortHours: [0.5, 2],
    measureWithEval: true,
  }),
  C8: (f) => ({
    title: t("Relire le fichier généré par IA", "Review the AI-generated file"),
    action: t(
      `Relire et réécrire ${firstPath(f, "AGENTS.md")} à la main`,
      `Review and rewrite ${firstPath(f, "AGENTS.md")} by hand`,
    ),
    paths: paths(f, ["AGENTS.md"]),
    effortHours: [1, 2],
    measureWithEval: true,
  }),
  C9: (f) => ({
    title: t("Supprimer le contenu caché", "Remove hidden content"),
    action: t(
      `Supprimer le contenu caché de ${firstPath(f, "AGENTS.md")} et chercher qui l'a ajouté`,
      `Remove the hidden content from ${firstPath(f, "AGENTS.md")} and find who added it`,
    ),
    paths: paths(f, ["AGENTS.md"]),
    effortHours: [0.25, 1],
  }),
  D1: (f) => {
    const e = f.evidence[0];
    const where = e?.path ? `${e.path}${e.line ? `:${e.line}` : ""}` : "?";
    if (f.status !== "fail")
      return {
        title: t("Vérifier les secrets possibles", "Review the possible secrets"),
        action: t(
          `Vérifier que ces clés de test sont factices, puis les ajouter à \`allowlist.secrets\` → ${where}`,
          `Check these test keys are throwaway, then add them to \`allowlist.secrets\` → ${where}`,
        ),
        paths: paths(f, []),
        effortHours: [0.25, 1],
      };
    return {
      title: t("Révoquer et retirer les secrets", "Rotate and remove the secrets"),
      action: t(
        `Révoquer la clé (${e?.note ?? "secret"}), puis la retirer du code et de l'historique → ${where}`,
        `Rotate the key (${e?.note ?? "secret"}), then remove it from code and history → ${where}`,
      ),
      paths: paths(f, []),
      effortHours: [2, 4],
    };
  },
  D2: () => ({
    title: t("Ignorer .env et les clés", "Ignore .env and key files"),
    action: t(
      "Ajouter `.env*`, `*.pem`, `*.key` à .gitignore et retirer les .env commités",
      "Add `.env*`, `*.pem`, `*.key` to .gitignore and untrack committed .env files",
    ),
    paths: [".gitignore"],
    effortHours: [0.25, 0.5],
  }),
  D3: (f) => ({
    title: t("Sécuriser les réglages Claude Code", "Harden the Claude Code settings"),
    action: f.evidence.some((e) => e.note?.includes("bypassPermissions"))
      ? t(
          "Retirer `bypassPermissions` de .claude/settings.json",
          "Remove `bypassPermissions` from .claude/settings.json",
        )
      : t(
          "Ajouter `Read(**/.env)` à `permissions.deny` dans .claude/settings.json",
          "Add `Read(**/.env)` to `permissions.deny` in .claude/settings.json",
        ),
    paths: [".claude/settings.json"],
    effortHours: [0.25, 0.5],
  }),
  D4: () => ({
    title: t("Remettre Codex dans son bac à sable", "Put Codex back in its sandbox"),
    action: t(
      'Mettre `sandbox_mode = "workspace-write"` dans .codex/config.toml',
      'Set `sandbox_mode = "workspace-write"` in .codex/config.toml',
    ),
    paths: [".codex/config.toml"],
    effortHours: [0.25, 0.5],
  }),
  D5: (f) => ({
    title: t("Sécuriser les serveurs MCP", "Harden the MCP servers"),
    action: t(
      `Figer les versions et passer les secrets par variables dans ${firstPath(f, ".mcp.json")}`,
      `Pin versions and pass secrets through env vars in ${firstPath(f, ".mcp.json")}`,
    ),
    paths: paths(f, [".mcp.json"]),
    effortHours: [0.5, 1],
  }),
  D6: () => ({
    title: t("Bloquer les secrets avant le commit", "Block secrets before commit"),
    action: t(
      "Ajouter gitleaks dans .pre-commit-config.yaml (ou un hook PreToolUse)",
      "Add gitleaks to .pre-commit-config.yaml (or a PreToolUse hook)",
    ),
    paths: [".pre-commit-config.yaml"],
    effortHours: [0.5, 1],
  }),
  D7: () => ({
    title: t("Donner un propriétaire aux fichiers IA", "Give AI config files an owner"),
    action: t(
      "Ajouter AGENTS.md, CLAUDE.md, .claude/, .mcp.json à CODEOWNERS",
      "Add AGENTS.md, CLAUDE.md, .claude/, .mcp.json to CODEOWNERS",
    ),
    paths: [".github/CODEOWNERS"],
    effortHours: [0.25, 0.5],
  }),
  D8: (f) => ({
    title: t("Fermer la porte à l'injection en CI", "Close prompt injection in CI"),
    action: t(
      `Retirer les déclencheurs non fiables ou les droits d'écriture de ${firstPath(f, "workflow")}`,
      `Remove untrusted triggers or write permissions from ${firstPath(f, "the workflow")}`,
    ),
    paths: paths(f, []),
    effortHours: [1, 2],
  }),
  D9: (f) => ({
    title: t("Exclure les fichiers sensibles des outils IA", "Exclude sensitive files from AI tools"),
    action: t(
      `Créer ${firstPath(f, ".cursorignore")} avec .env*, secrets/, données clients`,
      `Create ${firstPath(f, ".cursorignore")} with .env*, secrets/, client data`,
    ),
    paths: paths(f, [".cursorignore"]),
    effortHours: [0.25, 0.5],
  }),
  E3: () => ({
    title: t("Écrire la politique IA", "Write the AI policy"),
    action: t(
      "Créer AI_POLICY.md : outils autorisés, données interdites, attribution",
      "Create AI_POLICY.md: allowed tools, forbidden data, attribution",
    ),
    paths: ["AI_POLICY.md"],
    effortHours: [1, 3],
  }),
  E4: () => ({
    title: t("Déclarer le périmètre du dépôt", "Declare the repo scope"),
    action: t(
      "Créer `.hx/policy.yaml` avec `scope: client-restricted | internal | open-source` et le commiter",
      "Create `.hx/policy.yaml` with `scope: client-restricted | internal | open-source` and commit it",
    ),
    paths: [".hx/policy.yaml"],
    effortHours: [0.1, 0.25],
  }),
  E5: (f) =>
    f.evidence.some((e) => e.note?.startsWith("declared: clientAiClause="))
      ? {
          title: t("Obtenir l'accord écrit du client pour l'IA", "Get the client's written approval for AI"),
          action: t(
            "Faire valider l'usage de l'IA par le client, ou déclarer `scope: internal` dans `.hx/policy.yaml` si ce dépôt n'est pas couvert par le contrat",
            "Get AI use approved by the client, or declare `scope: internal` in `.hx/policy.yaml` if the contract does not cover this repo",
          ),
          paths: [".hx/policy.yaml"],
          effortHours: [1, 8],
        }
      : {
          title: t("Retirer l'IA du dépôt client-restricted", "Remove AI from the client-restricted repo"),
          action: t(
            `Retirer la config IA (${firstPath(f, "AGENTS.md")}…) ou obtenir l'accord écrit du client puis changer \`scope\``,
            `Remove the AI config (${firstPath(f, "AGENTS.md")}…) or get the client's written approval and change \`scope\``,
          ),
          paths: paths(f, [".hx/policy.yaml"]),
          effortHours: [1, 4],
        },
  E6: () => ({
    title: t("Aligner l'attribution sur la politique", "Align attribution with the policy"),
    action: t(
      "Régler l'attribution des commits IA (ex. `attribution` dans les réglages Claude Code)",
      "Configure AI commit attribution (e.g. `attribution` in Claude Code settings)",
    ),
    paths: [".claude/settings.json"],
    effortHours: [0.5, 1],
  }),
  E7: () => ({
    title: t("Passer l'IA sur des comptes société", "Move AI use to company accounts"),
    action: t(
      "Remplacer les comptes personnels et gratuits par des sièges société (Team/Enterprise) et imposer la connexion org (`forceLoginOrgUUID` dans les réglages gérés Claude Code)",
      "Replace personal and free accounts with company seats (Team/Enterprise) and enforce org login (`forceLoginOrgUUID` in Claude Code managed settings)",
    ),
    paths: ["/Library/Application Support/ClaudeCode/managed-settings.json"],
    effortHours: [2, 8],
  }),
  F3: () => ({
    title: t("Alléger le contexte chargé", "Slim the loaded context"),
    action: t(
      "Ramener les fichiers chargés à la racine sous ~2 000 tokens",
      "Bring the files loaded at the root under ~2,000 tokens",
    ),
    paths: ["AGENTS.md"],
    effortHours: [1, 2],
    measureWithEval: true,
  }),
  F4: () => ({
    title: t("Plafonner la dépense des agents", "Cap agent spend"),
    action: t(
      "Ajouter `--max-budget-usd` aux étapes CI des agents, ou une passerelle LLM avec budget",
      "Add `--max-budget-usd` to CI agent steps, or an LLM gateway with a budget",
    ),
    paths: [".github/workflows/"],
    effortHours: [1, 2],
  }),
};

/** Governance-critical first (removes a cap, E5 before the rest), then points per hour of effort. */
export function pickTopFixes(findings: ScanFinding[], max = 3): Fix[] {
  const candidates: Fix[] = [];
  for (const f of findings) {
    const make = FIX_CATALOG[f.checkId];
    if (!make || f.score === null || f.score >= 10) continue;
    const draft = make(f);
    const removesCap = !!f.capsGradeAt && f.status === "fail";
    const pointsGained = pointsIfFixed(findings, f.checkId);
    if (pointsGained <= 0 && !removesCap) continue;
    candidates.push({
      id: `fix-${f.checkId.toLowerCase()}`,
      checkIds: [f.checkId],
      category: f.category,
      ...draft,
      pointsGained,
      removesCap,
      measureWithEval: draft.measureWithEval ?? false,
    });
  }
  const rank = (x: Fix) => (x.removesCap ? (x.checkIds[0] === "E5" ? 2 : 1) : 0);
  const perHour = (x: Fix) => x.pointsGained / ((x.effortHours[0] + x.effortHours[1]) / 2);
  return candidates
    .sort((a, b) => rank(b) - rank(a) || perHour(b) - perHour(a) || a.id.localeCompare(b.id))
    .slice(0, max);
}
