import { parse as parseYaml } from "yaml";
import type { FileIndex } from "../files.js";

export interface Workflow {
  path: string;
  provider: "github" | "gitlab" | "azure" | "jenkins" | "bitbucket" | "circleci";
  text: string;
  /**
   * `text` plus the bodies of the package.json / composer.json scripts it calls (recursively), so
   * `npm run ci:backend:test` counts as the `./mvnw verify` it runs. Use it to ask "what does CI run".
   */
  runText: string;
  /** Trigger names (GitHub `on:` keys); empty for providers without a trigger model we parse. */
  triggers: string[];
  /** Runs on pull/merge requests. */
  onPr: boolean;
  /**
   * `onPr` rests on a server-side setting we cannot see offline: Jenkins multibranch and Azure Pipelines
   * PR validation, CircleCI fork-PR builds. Checks that credit PR CI say "assumed" when they rely on it.
   */
  prAssumed: boolean;
  /** Declares `write` permissions (or `write-all`). */
  writePermissions: boolean;
  usesSecrets: boolean;
}

const CI_FILES: [string, Workflow["provider"]][] = [
  ["/.github/workflows/*.yml", "github"],
  ["/.github/workflows/*.yaml", "github"],
  ["/.gitlab-ci.yml", "gitlab"],
  ["/.gitlab-ci.yaml", "gitlab"],
  ["/.gitlab/ci/*.yml", "gitlab"],
  ["/azure-pipelines*.yml", "azure"],
  ["/azure-pipelines*.yaml", "azure"],
  ["/.azure-pipelines/*.yml", "azure"],
  ["/.azure/pipelines/*.yml", "azure"],
  ["/.pipelines/*.yml", "azure"],
  ["/Jenkinsfile", "jenkins"],
  ["/Jenkinsfile.*", "jenkins"],
  ["/jenkins/Jenkinsfile*", "jenkins"],
  ["/bitbucket-pipelines.yml", "bitbucket"],
  ["/.circleci/config.yml", "circleci"],
];

/**
 * Azure Pipelines files may have any name (`ci.yml` in dotnet/eShop): a root YAML with a top-level
 * `trigger:`/`pr:` and `pool:`/`stages:`/`jobs:`/`steps:`/`extends:` is one.
 */
const AZURE_SHAPE = (text: string) =>
  /^(trigger|pr):/m.test(text) && /^(pool|stages|jobs|steps|extends):/m.test(text);

/** Scripts CI may call by name: root package.json and composer.json. */
export interface ScriptTables {
  npm: Record<string, string>;
  composer: Record<string, string>;
  /** package.json `config`, for `$npm_package_config_<key>` in script names. */
  npmConfig?: Record<string, string>;
}

const NPM_CALL = /\b(?:npm|pnpm|yarn|bun)(?:\s+run(?:-script)?)?\s+([\w:.-]+)/g;
const COMPOSER_CALL = /\bcomposer(?:\s+run(?:-script)?)?\s+([\w:.-]+)|(?:^|[\s"'])@([\w:.-]+)/g;

/** Appends the scripts `text` calls, recursively (depth 5), each once. */
export function expandScripts(text: string, scripts: ScriptTables): string {
  const seen = new Set<string>();
  let out = text;
  const vars = (t: string) =>
    t.replace(/\$\{?npm_package_config_(\w+)\}?/g, (m, k: string) => scripts.npmConfig?.[k] ?? m);
  let frontier = vars(text);
  for (let depth = 0; depth < 5 && frontier; depth++) {
    let next = "";
    for (const m of frontier.matchAll(NPM_CALL)) {
      const name = m[1] as string;
      const body = scripts.npm[name];
      if (body !== undefined && !seen.has(`npm:${name}`)) {
        seen.add(`npm:${name}`);
        next += `\n${vars(body)}`;
      }
    }
    for (const m of frontier.matchAll(COMPOSER_CALL)) {
      const name = (m[1] ?? m[2]) as string;
      const body = scripts.composer[name];
      if (body !== undefined && !seen.has(`composer:${name}`)) {
        seen.add(`composer:${name}`);
        next += `\n${body}`;
      }
    }
    out += next;
    frontier = next;
  }
  return out;
}

function githubTriggers(doc: unknown): string[] {
  const on = (doc as Record<string, unknown> | null)?.on ?? (doc as Record<string, unknown> | null)?.true;
  if (typeof on === "string") return [on];
  if (Array.isArray(on)) return on.filter((x): x is string => typeof x === "string");
  if (on && typeof on === "object") return Object.keys(on);
  return [];
}

function hasWrite(perms: unknown): boolean {
  if (perms === "write-all") return true;
  if (perms && typeof perms === "object") return Object.values(perms).some((v) => v === "write");
  return false;
}

export async function readWorkflows(
  files: FileIndex,
  read: (p: string) => Promise<string | null>,
  scripts: ScriptTables = { npm: {}, composer: {} },
): Promise<Workflow[]> {
  const out: Workflow[] = [];
  const candidates: [string, Workflow["provider"]][] = [];
  for (const [glob, provider] of CI_FILES)
    for (const path of files.list(glob)) candidates.push([path, provider]);
  for (const path of files.list("/*.yml").concat(files.list("/*.yaml")))
    if (!candidates.some(([p]) => p === path) && AZURE_SHAPE((await read(path)) ?? ""))
      candidates.push([path, "azure"]);
  for (const [path, provider] of candidates) {
    const text = (await read(path)) ?? "";
    let triggers: string[] = [];
    let writePermissions = /permissions:\s*write-all/.test(text);
    if (provider === "github") {
      try {
        const doc = parseYaml(text) as Record<string, unknown> | null;
        triggers = githubTriggers(doc);
        const jobs = (doc?.jobs ?? {}) as Record<string, { permissions?: unknown }>;
        writePermissions =
          hasWrite(doc?.permissions) ||
          Object.values(jobs).some((j) => hasWrite(j?.permissions)) ||
          writePermissions;
      } catch {
        // unparsable workflow: fall back to text heuristics
        triggers = [
          ...text.matchAll(/^\s{0,4}(pull_request_target|pull_request|push|issue_comment|issues)\s*:/gm),
        ].map((m) => m[1] as string);
      }
    }
    const onPr =
      provider === "github"
        ? triggers.some((t) => t === "pull_request" || t === "pull_request_target" || t === "merge_group")
        : provider === "gitlab"
          ? !/workflow:\s*\n\s*rules:[\s\S]*?when:\s*never/.test(text) // GitLab runs MR/branch pipelines by default
          : provider === "circleci"
            ? !/branches:\s*\n\s*only:/.test(text) // CircleCI builds every pushed branch, PRs included, unless filtered
            : provider === "azure"
              ? !/^pr:\s*none\b/m.test(text) // without a `pr:` key Azure Pipelines validates PRs to every branch
              : provider === "jenkins"
                ? true // multibranch pipelines build every branch and PR (`changeRequest()` only narrows stages)
                : provider === "bitbucket"
                  ? /^\s{2}(default|pull-requests):/m.test(text) // `default` runs on every pushed branch
                  : /\b(pr|pull_request|pullrequest|merge_request|change_request|pull-requests)\b/i.test(
                      text,
                    );
    const prAssumed = onPr && (provider === "jenkins" || provider === "azure" || provider === "circleci");
    out.push({
      path,
      provider,
      text,
      runText: expandScripts(text, scripts),
      triggers: triggers.sort(),
      onPr,
      prAssumed,
      writePermissions,
      usesSecrets: /\$\{\{\s*secrets\./.test(text),
    });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Bilingual text of the PR assumption behind a workflow (`prAssumed`), one per provider. */
export function prAssumption(provider: Workflow["provider"]) {
  if (provider === "circleci")
    return {
      fr: "CircleCI supposé construire les PR, y compris celles des forks (réglage du projet, invisible hors ligne)",
      en: "CircleCI assumed to build PRs, fork PRs included (a project setting, not visible offline)",
    };
  if (provider === "jenkins")
    return {
      fr: "Jenkins supposé construire les PR (pipeline multibranch, réglage serveur)",
      en: "Jenkins assumed to build PRs (multibranch pipeline, a server setting)",
    };
  return {
    fr: "Azure Pipelines supposé valider les PR (politique de branche, invisible hors ligne)",
    en: "Azure Pipelines assumed to validate PRs (a branch policy, not visible offline)",
  };
}

/** Maven/Gradle invocation, wrapper or not, flags allowed before the goal: `./mvnw -B -ntp verify`. */
const MVN = String.raw`(?:\.\/)?mvnw?(?:\.cmd)?(?:\s+-[\w.:=$-]+(?:\s+[\w.=-]+(?=\s+-))?)*\s+(?:[\w:.-]+\s+)*?`;
const GRADLE = String.raw`(?:\.\/)?gradlew?(?:\.bat)?(?:\s+-[\w.:=$-]+)*\s+(?:[\w:.-]+\s+)*?`;

export const TEST_CMD = new RegExp(
  String.raw`\b((pnpm|npm|yarn|bun)( run)? test\b|vitest|jest|mocha|pytest|tox\b|go test|cargo test|make test|just test|` +
    String.raw`${MVN}(test|verify|install)\b|${GRADLE}(test|check|build)\b|dotnet test|rspec|phpunit|pest\b|artisan test|` +
    String.raw`composer (run(-script)? )?test\b|playwright test|vp test|ng test|karma start|cypress run|mix test)`,
);
export const LINT_CMD =
  /\b((pnpm|npm|yarn|bun)( run)? (lint|check|format:check|fmt:check|format|fmt)\b|biome (check|ci|lint)|eslint|oxlint|ruff|flake8|pylint|black (--check|\.)|golangci-lint|go vet|cargo clippy|cargo fmt|prettier (--check|-c)|vp (lint|fmt|check)\b|dprint check|deno (lint|fmt)\b|make (lint|format|fmt|check)\b|just (lint|format|fmt)\b|pre-commit run|pre-commit\/action|tox -e \w*(lint|style)|rubocop|npx (standard|xo)\b|ng lint|next lint|mix format --check-formatted|mix credo|(checkstyle|spotless|pmd|spotbugs|ktlint|detekt|spring-javaformat):?(check|validate|apply)?\b|spotlessCheck|ktlintCheck|dotnet format|php-cs-fixer|phpcs|pint\b|mago (lint|format|analy[sz]e)|ecs check|composer (run(-script)? )?(lint|cs|cs:check|style|format:check|pint|phpcs)\b)/;

/**
 * A JVM build that runs the lint plugins bound to its lifecycle (`mvn verify`, `gradle check/build`).
 * Counts as lint only when the build declares a lint plugin (JvmFacts.lintPlugins).
 */
export const JVM_BUILD_CMD = new RegExp(
  String.raw`\b(${MVN}(verify|install|validate)\b|${GRADLE}(check|build)\b)`,
);

/** A .NET build: with TreatWarningsAsErrors or EnforceCodeStyleInBuild, analyzer warnings fail it. */
export const DOTNET_BUILD_CMD = /\bdotnet (build|test|publish)\b/;
export const TYPECHECK_CMD =
  /\b(tsc\b|(pnpm|npm|yarn|bun)( run)? (typecheck|type-check|build)\b|mypy|pyright|vue-tsc|ng build|phpstan|psalm|mix dialyzer|composer (run(-script)? )?(analy[sz]e|stan|phpstan|psalm|static-analysis)\b)/;
