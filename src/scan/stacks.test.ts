import { describe, expect, it } from "vitest";
import type { ScanReport } from "../core/index.js";
import { expandScripts } from "./detectors/ci.js";
import { scan } from "./scan.js";
import { scanText } from "./secrets.js";
import { makeRepo } from "./test-helpers.js";

// Regression fixtures for false positives found on Java, .NET, Angular and PHP repos
// (docs/research/scan-validation-2026-10-stacks.md). Synthetic: only the pattern is reproduced.

const NOW = new Date("2026-10-29T10:00:00Z");
const finding = (r: ScanReport, id: string) => {
  const f = r.findings.find((x) => x.checkId === id);
  if (!f) throw new Error(`no finding ${id}`);
  return f;
};
const json = (v: unknown) => JSON.stringify(v, null, 2);
const run = async (files: Record<string, string>) => scan(await makeRepo(files), { now: NOW });
const prWorkflow = (...steps: string[]) =>
  `on: [push, pull_request]\njobs:\n  b:\n    runs-on: ubuntu-latest\n    steps:\n${steps.map((s) => `      - run: ${s}`).join("\n")}\n`;

const pom = (extra = "", deps = "") => `<project>
  <properties><java.version>17</java.version></properties>
  <dependencies>
    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-test</artifactId>${deps}</dependency>
  </dependencies>
  <build><plugins>
    <plugin><artifactId>maven-enforcer-plugin</artifactId>
      <configuration><rules><requireJavaVersion><version>[17,)</version></requireJavaVersion></rules></configuration>
    </plugin>
    ${extra}
  </plugins></build>
</project>
`;
const CHECKSTYLE = "<plugin><artifactId>maven-checkstyle-plugin</artifactId></plugin>";
const JACOCO = "<plugin><groupId>org.jacoco</groupId><artifactId>jacoco-maven-plugin</artifactId></plugin>";
const javaApp = {
  mvnw: "#!/bin/sh\n",
  ".mvn/wrapper/maven-wrapper.properties":
    "distributionUrl=https://repo.maven.apache.org/apache-maven-3.9.9-bin.zip\n",
  "src/main/java/app/App.java": "package app;\npublic class App {}\n",
  "src/test/java/app/AppTest.java": "package app;\nclass AppTest {}\n",
};

describe("Maven/Gradle (spring-petclinic)", () => {
  it("counts lint plugins run by `./mvnw -B verify`, JaCoCo, and the wrapper as a pin", async () => {
    const r = await run({
      ...javaApp,
      "pom.xml": pom(CHECKSTYLE + JACOCO),
      ".devcontainer/devcontainer.json": "{}\n",
      ".github/workflows/maven.yml": prWorkflow("./mvnw -B verify"),
    });
    expect(finding(r, "A3").score).toBe(10);
    expect(finding(r, "A5").score).toBe(10);
    expect(finding(r, "A7").score).toBe(10);
    const a8 = finding(r, "A8");
    expect([a8.score, a8.evidence.map((e) => e.note ?? e.path)]).toEqual([
      10,
      [".devcontainer/devcontainer.json", ".mvn/wrapper/maven-wrapper.properties", "maven: exact versions"],
    ]);
    expect(finding(r, "B7").evidence[0]?.note).toBe("java 17 (EOL 2027-10-31)");
  });

  it("does not credit lint without a lint plugin, and a dependency range means no lock", async () => {
    const r = await run({
      ...javaApp,
      "pom.xml": pom("", "<version>[3.0,)</version>"),
      ".github/workflows/maven.yml": prWorkflow("./mvnw -B verify"),
    });
    expect([finding(r, "A3").score, finding(r, "A5").score]).toEqual([5, 0]);
    expect(finding(r, "A2").evidence.map((e) => e.note)).toEqual([
      "test: ./mvnw test",
      "build: ./mvnw package",
    ]);
    expect(finding(r, "A8").summary?.en).toBe("No lockfile for maven");
  });

  it("flags an end-of-life Java level", async () => {
    const r = await run({
      ...javaApp,
      "pom.xml": pom().replace("17", "11").replace("<java.version>11", "<java.version>1.8"),
    });
    expect(finding(r, "B7").evidence[0]?.note).toBe("java 8 (EOL 2030-12-31)");
    const g = await run({
      ...javaApp,
      "build.gradle": "java { toolchain { languageVersion = JavaLanguageVersion.of(24) } }\n",
    });
    expect([finding(g, "B7").status, finding(g, "B7").evidence[0]?.note]).toEqual([
      "fail",
      "java 24 (EOL 2025-09-22)",
    ]);
  });
});

describe("Spring Boot + Angular monolith (jhipster-sample-app)", () => {
  const files = {
    ...javaApp,
    "pom.xml": pom(CHECKSTYLE),
    "angular.json": "{}\n",
    "src/main/webapp/app/app.ts": "export const x = 1;\n",
    "tsconfig.json": json({
      compilerOptions: { strict: true },
      angularCompilerOptions: { strictInjectionParameters: true },
    }),
    "package.json": json({
      name: "app",
      private: true,
      config: { default_environment: "prod" },
      scripts: {
        "ci:backend:test": "npm run backend:unit:test",
        "backend:unit:test": "./mvnw -ntp verify --batch-mode",
        "ci:frontend:test": "npm run webapp:build:$npm_package_config_default_environment && npm test",
        "webapp:build:prod": "ng build --configuration production",
        test: "ng test",
      },
      dependencies: { "@angular/core": "21.0.0" },
    }),
    ".github/workflows/ci.yml": prWorkflow("npm run ci:backend:test", "npm run ci:frontend:test"),
  };

  it("follows npm scripts from CI down to `./mvnw verify` and `ng build`", async () => {
    const r = await run(files);
    expect(finding(r, "A3").score).toBe(10);
    const a4 = finding(r, "A4");
    expect([a4.score, a4.summary?.en]).toEqual([
      7,
      "Strict TypeScript, checked in CI, Angular templates not strict",
    ]);
    const strictTemplates = JSON.parse(files["tsconfig.json"]);
    strictTemplates.angularCompilerOptions.strictTemplates = true;
    expect(finding(await run({ ...files, "tsconfig.json": json(strictTemplates) }), "A4").score).toBe(10);
  });

  it("requires a lockfile per ecosystem: Maven exact versions do not lock npm", async () => {
    expect(finding(await run(files), "A8").summary?.en).toBe("No lockfile for npm");
  });

  it("expands npm and composer scripts, resolving $npm_package_config_*", () => {
    const out = expandScripts("npm run a && composer test", {
      npm: { a: "npm run b:$npm_package_config_env", "b:prod": "ng build" },
      composer: { test: "@php artisan test" },
      npmConfig: { env: "prod" },
    });
    expect(out).toContain("ng build");
    expect(out).toContain("artisan test");
  });
});

describe(".NET solution (eShop)", () => {
  const csproj = (sdk = "Microsoft.NET.Sdk.Web") =>
    `<Project Sdk="${sdk}"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>\n`;
  const files: Record<string, string> = {
    "eShop.slnx": '<Solution><Project Path="src/Api/Api.csproj" /></Solution>\n',
    "Directory.Build.props":
      "<Project><PropertyGroup><TreatWarningsAsErrors>true</TreatWarningsAsErrors></PropertyGroup></Project>\n",
    "global.json": json({ sdk: { version: "10.0.100" } }),
    "src/Api/Api.csproj": csproj(),
    "tests/Api.UnitTests/Api.UnitTests.csproj": csproj("MSTest.Sdk"),
    "tests/Api.UnitTests/ApiTests.cs": "class ApiTests {}\n",
    "e2e/a.spec.ts": "test('a', () => {});\n",
    "playwright.config.ts": "export default {};\n",
  };
  for (let i = 0; i < 30; i++) files[`src/Api/F${i}.cs`] = `class F${i} {}\n`;

  it("derives dotnet commands from the .slnx and judges C#, not 2 Playwright files", async () => {
    const r = await run(files);
    expect(finding(r, "A2").evidence.map((e) => e.note)).toEqual([
      "test: dotnet test eShop.slnx",
      "build: dotnet build eShop.slnx",
    ]);
    expect([finding(r, "A4").score, finding(r, "A4").summary?.en]).toEqual([10, "Compiled typed language"]);
    expect(finding(r, "A1").evidence.map((e) => e.note)).toContain("framework: mstest");
    expect(finding(r, "B7").evidence[0]?.note).toBe("dotnet 10 (EOL 2028-11-14)");
  });

  it("finds an Azure pipeline under any root name and analyzer-enforcing builds", async () => {
    const r = await run({
      ...files,
      "Directory.Build.props":
        "<Project><PropertyGroup><TreatWarningsAsErrors>true</TreatWarningsAsErrors><AnalysisLevel>latest-recommended</AnalysisLevel></PropertyGroup></Project>\n",
      "ci.yml":
        "trigger:\n  branches:\n    include: [main]\npool:\n  vmImage: ubuntu-latest\nsteps:\n  - script: dotnet build && dotnet test\n",
    });
    expect(finding(r, "A3").evidence).toEqual([{ path: "ci.yml", note: "runs on PR (assumed)" }]);
    expect(finding(r, "A3").score).toBe(10);
    expect(finding(r, "A5").score).toBe(10);
  });

  it("skips generated and migration files in B1", async () => {
    const big = Array.from({ length: 1200 }, (_, i) => `  int f${i};`).join("\n");
    const r = await run({
      ...files,
      "src/Api/Protos/Basket.cs": `// <auto-generated>\n//     Generated by the protocol buffer compiler.  DO NOT EDIT!\n${big}\n`,
      "src/Api/Infrastructure/Migrations/20240101_Init.cs": `${big}\n`,
      "src/Api/Infrastructure/Migrations/OrderingContextModelSnapshot.cs": `${big}\n`,
    });
    expect(finding(r, "B1").summary?.en).toBe("0 files > 1,000 lines (0.0%)");
  });
});

describe("Laravel + Vue (koel)", () => {
  const files: Record<string, string> = {
    artisan: "#!/usr/bin/env php\n",
    "composer.json": json({
      require: { php: ">=8.3", "laravel/framework": "^12.0" },
      "require-dev": { "phpunit/phpunit": "^11", "larastan/larastan": "^3" },
      scripts: { test: "@php artisan test --parallel", lint: "mago lint", analyze: "phpstan analyse" },
      config: { platform: { php: "8.3.0" } },
    }),
    "composer.lock": "{}\n",
    "phpstan.neon.dist": "parameters:\n    level: 5\n",
    "app/Models/User.php": "<?php\nclass User {}\n",
    "tests/Unit/UserTest.php": "<?php\nclass UserTest {}\n",
    ".github/workflows/test.yml": prWorkflow(
      "composer test",
      "composer lint",
      "composer analyze -- --no-progress",
    ),
  };

  it("recognises composer test / artisan test / phpstan in CI", async () => {
    const r = await run(files);
    expect(finding(r, "A3").score).toBe(10);
    expect([finding(r, "A4").score, finding(r, "A4").summary?.en]).toEqual([10, "PHPStan/Psalm in CI"]);
    expect(finding(r, "A5").score).toBe(10);
    expect(finding(r, "A1").evidence.map((e) => e.note)).toContain("framework: phpunit");
    expect(finding(r, "B7").evidence[0]?.note).toBe("php 8.3 (EOL 2027-12-31)");
  });

  it("fails PHP without a static analyser, and an EOL PHP version", async () => {
    const { "phpstan.neon.dist": _, ...noStan } = files;
    const r = await run({
      ...noStan,
      "composer.json": json({ require: { php: "^8.1" }, scripts: { test: "phpunit" } }),
      ".github/workflows/test.yml": prWorkflow("composer test"),
    });
    expect(finding(r, "A4").score).toBe(0);
    expect(finding(r, "B7").evidence[0]?.note).toBe("php 8.1 (EOL 2025-12-31)");
  });
});

describe("C3: paths that are gone on purpose, package specifiers, word pairs", () => {
  it("does not report them, but still reports a real dead path", async () => {
    const r = await run({
      "package.json": json({ name: "a", private: true, dependencies: { "vite-plus": "1.0.0" } }),
      "bootstrap/app.php": "<?php\n",
      "src/a.ts": "export const a = 1;\n",
      "AGENTS.md": [
        "- In Laravel 12, middleware are no longer registered in `app/Http/Kernel.php`; use `bootstrap/app.php`.",
        "- Import from `vite-plus/test` instead of `vitest`.",
        "- Once the run is `completed/success`, publish the release.",
        "- The docs plugin generates `llms.txt` on build.",
        "- Entry point: `src/old/main.ts`.",
      ].join("\n"),
    });
    const c3 = finding(r, "C3");
    expect(c3.evidence.map((e) => e.note)).toEqual(["src/old/main.ts"]);
    expect(c3.summary?.en).toBe("1 of 2 paths don't exist");
  });
});

describe("D1: framework config credentials", () => {
  const review = (path: string, text: string) => scanText(path, text).map((h) => [h.confidence, h.reason]);

  it("ignores placeholders and reviews dev defaults, samples and GUIDs", () => {
    expect(
      review("src/main/resources/application.properties", `spring.datasource.password=${"$"}{DB_PASS}\n`),
    ).toEqual([]);
    expect(
      review("src/main/resources/application.yml", "    password:\n    key-store-password: password\n"),
    ).toEqual([]);
    expect(
      review(
        "src/main/resources/application-mysql.properties",
        `spring.datasource.password=${"$"}{MYSQL_PASS:petclinic}\n`,
      ),
    ).toEqual([["review", "default of an env placeholder"]]);
    expect(
      review(
        "src/Api/appsettings.Development.json",
        '  "Db": "Host=localhost;Username=postgres;Password=yourWeak(!)Password"\n',
      ),
    ).toEqual([["review", "dev/sample profile"]]);
    expect(
      review("src/Hooks/appsettings.json", '    "Token": "6168DB8D-DC58-4094-AF24-483278923590"\n'),
    ).toEqual([["review", "GUID (often an identifier)"]]);
    const sample = Buffer.from("my-secret-key-which-should-be-changed-in-production").toString("base64");
    expect(review("config/application.yml", `        base64-secret: ${sample}\n`)).toEqual([
      ["review", "base64 of readable text (sample)"],
    ]);
    expect(review(".env.example", "APP_KEY=\nDB_PASSWORD=\nMAIL_PASSWORD=null\n")).toEqual([]);
  });

  it("keeps a random-looking secret in a production profile high", () => {
    const hex = "07a00779cfd8d372c73b40631b62c6a3e8f0b1d2c4e5f60718293a4b5c6d7e8f";
    expect(
      review("src/main/resources/config/application-prod.yml", `        base64-secret: ${hex}\n`),
    ).toEqual([["high", undefined]]);
  });
});

describe("B7: Angular version", () => {
  it("flags an end-of-life Angular major in an app", async () => {
    const r = await run({
      "package.json": json({ name: "app", private: true, dependencies: { "@angular/core": "^18.2.0" } }),
      "src/main.ts": "export {};\n",
    });
    expect([finding(r, "B7").status, finding(r, "B7").evidence.map((e) => e.note)]).toEqual([
      "fail",
      ["angular 18 (EOL 2025-11-21)"],
    ]);
  });
});

describe("Assumptions are stated, not hidden", () => {
  it("A8 says exact Maven versions are assumed to work as a lockfile", async () => {
    const r = await run({ ...javaApp, "pom.xml": pom(), ".devcontainer/devcontainer.json": "{}\n" });
    const a8 = finding(r, "A8");
    expect(a8.score).toBe(10);
    expect(a8.assumptions?.map((a) => a.en)).toEqual(["exact Maven versions assumed to work as a lockfile"]);
    // An npm-only repo with a real lockfile assumes nothing.
    const n = await run({
      "package.json": json({ name: "app", dependencies: { a: "1.0.0" } }),
      "package-lock.json": "{}\n",
      "src/a.js": "x\n",
    });
    expect(finding(n, "A8").assumptions).toBeUndefined();
  });

  it("A3 says Jenkins, Azure and CircleCI PR builds are assumed, but not when a GitHub workflow covers PRs", async () => {
    const app = {
      "package.json": json({ name: "app", scripts: { test: "vitest", lint: "eslint ." } }),
      "src/a.ts": "export const a = 1;\n",
    };
    const jenkins = await run({
      ...app,
      Jenkinsfile: "pipeline { stages { stage('t') { steps { sh 'npm test && npm run lint' } } } }\n",
    });
    const a3 = finding(jenkins, "A3");
    expect(a3.score).toBe(10);
    expect(a3.assumptions?.map((a) => a.en)).toEqual([
      "Jenkins assumed to build PRs (multibranch pipeline, a server setting)",
    ]);
    const circle = await run({
      ...app,
      ".circleci/config.yml": "version: 2.1\njobs:\n  t:\n    steps:\n      - run: npm test\n",
    });
    expect(finding(circle, "A3").assumptions?.[0]?.fr).toContain("CircleCI supposé construire les PR");
    const azure = await run({
      ...app,
      "azure-pipelines.yml":
        "trigger:\n  - main\npool:\n  vmImage: ubuntu-latest\nsteps:\n  - script: npm test\n",
    });
    expect(finding(azure, "A3").assumptions?.[0]?.en).toContain("Azure Pipelines assumed");
    const both = await run({
      ...app,
      Jenkinsfile: "pipeline { stages { stage('d') { steps { sh 'npm test' } } } }\n",
      ".github/workflows/ci.yml": prWorkflow("npm test", "npm run lint"),
    });
    expect(finding(both, "A3").assumptions).toBeUndefined();
  });
});
