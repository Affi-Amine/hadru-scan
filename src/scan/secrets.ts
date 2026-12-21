import { createHash } from "node:crypto";
import { posix } from "node:path";
import type { SecretFinding } from "../core/index.js";
import type { FileIndex } from "./files.js";
import type { GitReader } from "./git.js";

/**
 * Built-in secret rules (docs/research/scan-scorecard.md D1). Offline, no verification. When gitleaks is
 * on PATH its findings are merged in (gitleaks.ts) [E39].
 */
export const SECRET_RULES: { id: string; re: RegExp }[] = [
  { id: "aws-access-key-id", re: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/ },
  { id: "gcp-api-key", re: /\b(AIza[0-9A-Za-z_-]{35})\b/ },
  { id: "anthropic-api-key", re: /\b(sk-ant-[A-Za-z0-9_-]{20,})/ },
  { id: "openai-api-key", re: /\b(sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,})/ },
  { id: "github-token", re: /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,})\b/ },
  { id: "slack-token", re: /\b(xox[baprs]-[A-Za-z0-9-]{10,})/ },
  { id: "stripe-live-key", re: /\b((?:sk|rk)_live_[0-9a-zA-Z]{24,})/ },
  { id: "azure-storage-key", re: /AccountKey=([A-Za-z0-9+/=]{80,})/ },
  { id: "private-key", re: /(-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----)/ },
  // Supabase service-role JWT: bypasses row-level security. The `anon` key is public by design.
  {
    id: "supabase-service-role-key",
    re: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,})/,
  },
];

/** JWT payload, decoded; "" when it does not decode. */
function jwtPayload(token: string): string {
  try {
    return Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8");
  } catch {
    return "";
  }
}

/**
 * Test and fixture paths: keys there are usually throwaway, so matches are "to review" and never cap.
 * `*.test.*`, `*.spec.*`, `__tests__/`, `fixtures/`, `testdata/`, `test/`, `tests/`, `e2e/`, a top-level
 * `integration/`, `_test.go`, `test_*.py`.
 */
export const TEST_OR_FIXTURE_PATH =
  /(^|\/)(__tests__|__mocks__|__fixtures__|tests?|spec|fixtures?|testdata|test-data|test_data|e2e|integration[-_]?tests?)\/|^integration\/|\.(test|spec)\.[^/]+$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$/;

/** Documentation example values (AWS `…EXAMPLE`, `sk-test…`): never live. */
const EXAMPLE_VALUE = /example|dummy|fake|sample|placeholder|x{8,}|0{8,}|(?:1234){2,}|abcdef(?:abcdef)+/i;

/** A PEM body needs this many base64 characters: an Ed25519 PKCS#8 body is 64, RSA ones are ~1,600. */
const PEM_MIN_BODY = 60;
/** Bits per character; random base64 is close to 6, repeated or templated text is far below. */
const PEM_MIN_ENTROPY = 4;
/** Lines after BEGIN searched for a body. */
const PEM_MAX_LINES = 120;

export function shannon(s: string): number {
  if (!s) return 0;
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

/**
 * Base64 body after a PEM BEGIN marker, up to END. Works on real newlines and on `\n` escapes inside
 * one string literal. An interpolation (`${…}`, `{{…}}`, `%s`, `" + x + "`) means the body is built at runtime: no key.
 */
export function pemBody(lines: string[], start: number, col: number): string {
  let body = "";
  for (let i = start; i < Math.min(lines.length, start + PEM_MAX_LINES); i++) {
    let line = lines[i] ?? "";
    if (i === start) line = line.slice(col).replace(/^-----BEGIN [A-Z ]+-----/, "");
    const end = line.indexOf("-----END");
    const part = end >= 0 ? line.slice(0, end) : line;
    if (/\$\{|\{\{|%s|["'`]\s*\+\s*[A-Za-z_$][\w$.()]*\s*\+\s*["'`]/.test(part)) return "";
    for (const chunk of part.split(/\\n|\\r/)) {
      // Strip quotes, string concatenation and indentation; keep only a pure base64 run.
      const c = chunk.replace(/^[\s"'`+,]+|[\s"'`+,;]+$/g, "");
      if (/^[A-Za-z0-9+/=]+$/.test(c)) body += c;
      else if (c && !/^[A-Za-z-]+:\s/.test(c)) return body; // PEM headers like `Proc-Type:` are skipped
    }
    if (end >= 0) break;
  }
  return body;
}

function hasKeyBody(lines: string[], start: number, col: number): boolean {
  const body = pemBody(lines, start, col).replace(/=+$/, "");
  return body.length >= PEM_MIN_BODY && shannon(body) >= PEM_MIN_ENTROPY;
}

/** `.env`-style assignment of a credential-looking variable. Applied to .env* files only. */
const ENV_ASSIGN =
  /^\s*(?:export\s+)?([A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASSWORD|PASSWD|PWD|CREDENTIALS?)[A-Z0-9_]*)\s*=\s*["']?([^"'\s#]+)/;
const PLACEHOLDER =
  /^(|x+|\*+|\.{3}|<.*>|\$\{.*\}|\$[A-Z_]+|changeme|change_me|your[_-].*|example.*|placeholder|dummy|test|todo|none|null|false|true|secret|password)$/i;

/** Variable names that hold an identifier or a location even though they contain KEY/SECRET/TOKEN. */
const ENV_NOT_SECRET_NAME =
  /_(ID|IDS|NAME|NAMES|URL|URI|ENDPOINT|PATH|FILE|DIR|REGION|ARN|TTL|EXPIRY|EXPIRES?(_IN)?|LENGTH|ALGORITHM)$/;

const ENV_EXAMPLE = /\.(example|sample|template|dist|defaults?)$/i;

/**
 * Framework config files that hold credentials: Spring `application*.yml|properties` / `bootstrap*`,
 * ASP.NET `appsettings*.json`, Laravel-style `.env.example`.
 */
export const CONFIG_FILE =
  /(^|\/)((application|bootstrap)[\w.-]*\.(ya?ml|properties)|appsettings[\w.-]*\.json)$/i;
/** Config profiles meant for a laptop or CI, not production: values there are dev defaults. */
const DEV_PROFILE =
  /(^|[-_./])(dev|development|local|test|testdev|testprod|ci|e2e|docker|sample|samples|secret-samples|example|demo|h2)([-_.]|$)/i;
/** `password: …`, `spring.datasource.password=…`, `"ClientSecret": "…"`, `Password=…;` in a connection string. */
const CONFIG_ASSIGN =
  /(?:^|[\s"'{,.])([\w-]*(?:password|passwd|pwd|secret|token|api[-_]?key|apikey|access[-_]?key|private[-_]?key|credentials?)[\w-]*)["']?\s*[:=]\s*["']?([^"'\s,#]+)/i;
const CONN_PASSWORD = /\b(?:Password|Pwd)=([^;"'\s]+)/i;
/** Common local defaults (docker images, tutorials). */
const DEV_DEFAULT =
  /^(root|admin|postgres|sa|guest|user|pass|letmein|welcome|secret\d*|password\d*|passw0rd|p@ssw0rd|test\d*|dev|demo|changeit|default|mysecretpassword|example|admin123)$/i;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Real credentials are long and close to random; `petclinic` or `yourWeak(!)Password` are not. */
const CONFIG_MIN_LEN = 16;
const CONFIG_MIN_ENTROPY = 3.5;

/** Base64 that decodes to readable words (`bXktc2VjcmV0…` = "my-secret-key-which-should-be-changed…"). */
function decodesToText(v: string): boolean {
  if (!/^[A-Za-z0-9+/=_-]{24,}$/.test(v)) return false;
  const text = Buffer.from(v, "base64").toString("latin1");
  const printable = text.replace(/[^\x20-\x7e]/g, "").length / Math.max(1, text.length);
  return printable > 0.95 && /[a-z]{4,}/i.test(text);
}

/**
 * A credential in a framework config file. `${VAR}` and empty values are not credentials; a
 * `${VAR:default}` fallback, a dev-profile file, a dev default or a low-entropy value is "to review";
 * only a long random-looking value in a production-shaped file is high confidence.
 */
function configCredential(path: string, raw: string): Omit<Hit, "line"> | null {
  if (/^\s*(#|\/\/|<!--)/.test(raw)) return null;
  const m = raw.match(CONN_PASSWORD) ?? raw.match(CONFIG_ASSIGN);
  if (!m) return null;
  let value = (m.length > 2 ? m[2] : m[1]) ?? "";
  if (!value.startsWith("${")) value = value.replace(/\}+$/, "");
  let reason: string | undefined;
  const fallback = value.match(/^\$\{[\w.-]+:([^}]*)\}$/);
  if (fallback) {
    value = fallback[1] ?? "";
    reason = "default of an env placeholder";
  }
  if (!value || value.length < 6 || PLACEHOLDER.test(value) || /^\$|^%|^#\{|^\{\{|^@/.test(value))
    return null;
  if (/^(true|false|\d+|null|none|\[\]|\{\})$/i.test(value) || /^[A-Z][A-Z0-9_]*$/.test(value)) return null; // flags, env var names
  if (/^(https?:|file:|classpath:)|\.(pem|jks|p12|pfx|key|crt)$/i.test(value)) return null; // a location, not the secret
  const base = posix.basename(path);
  if (
    !reason &&
    (TEST_OR_FIXTURE_PATH.test(path) ||
      DEV_PROFILE.test(base.replace(/^(application|bootstrap|appsettings)/i, "")))
  )
    reason = TEST_OR_FIXTURE_PATH.test(path) ? "test path" : "dev/sample profile";
  if (
    !reason &&
    (DEV_DEFAULT.test(value) || EXAMPLE_VALUE.test(value) || /your|weak|change|sample/i.test(value))
  )
    reason = "dev default or placeholder";
  if (!reason && GUID.test(value)) reason = "GUID (often an identifier)";
  if (!reason && decodesToText(value)) reason = "base64 of readable text (sample)";
  if (!reason && (value.length < CONFIG_MIN_LEN || shannon(value) < CONFIG_MIN_ENTROPY))
    reason = "low entropy";
  return {
    ruleId: "config-credential",
    value,
    ...(reason ? { confidence: "review", reason } : { confidence: "high" }),
  };
}
/**
 * Why a matched text (a bare value or `NAME=value`) looks like a placeholder, for matches from other
 * scanners; undefined when it looks real. Same lists as the built-in rules.
 */
export function placeholderReason(match: string): string | undefined {
  const value = (match.split(/[=:]\s*/).pop() ?? "").trim().replace(/^["'`]|["'`,;]+$/g, "");
  if (!value) return undefined;
  if (EXAMPLE_VALUE.test(value)) return "example value";
  if (PLACEHOLDER.test(value) || DEV_DEFAULT.test(value) || /^(your|change)/i.test(value))
    return "dev default or placeholder";
  return undefined;
}

export const SKIP_FILES =
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|Cargo\.lock|go\.sum|poetry\.lock|uv\.lock)$/;

export const isEnvFile = (p: string) => /^\.env(\..+)?$/.test(posix.basename(p));

export const fingerprint = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 12);

interface Hit {
  ruleId: string;
  line: number;
  value: string;
  confidence: "high" | "review";
  reason?: string;
}

/**
 * Hits in one text. Values are returned only so the caller can fingerprint them; never store them.
 * A PEM header counts only with a real key body after it; for keys the fingerprint covers the body.
 */
export function scanText(path: string, text: string): Hit[] {
  const hits: Hit[] = [];
  const env = isEnvFile(path) && !ENV_EXAMPLE.test(path);
  const envExample = isEnvFile(path) && ENV_EXAMPLE.test(path);
  const config = CONFIG_FILE.test(path);
  const testPath = TEST_OR_FIXTURE_PATH.test(path);
  const lines = text.split("\n");
  lines.forEach((raw, i) => {
    for (const r of SECRET_RULES) {
      const m = raw.match(r.re);
      if (!m?.[1]) continue;
      let value = m[1];
      if (r.id === "private-key") {
        if (!hasKeyBody(lines, i, m.index ?? 0)) continue;
        value = pemBody(lines, i, m.index ?? 0);
      }
      if (r.id === "supabase-service-role-key" && !/"role"\s*:\s*"service_role"/.test(jwtPayload(value)))
        continue;
      const reason = testPath ? "test path" : EXAMPLE_VALUE.test(value) ? "example value" : undefined;
      hits.push({
        ruleId: r.id,
        line: i + 1,
        value,
        confidence: reason ? "review" : "high",
        ...(reason ? { reason } : {}),
      });
    }
    if (config) {
      const h = configCredential(path, raw);
      if (h) hits.push({ ...h, line: i + 1 });
    }
    // `.env.example`: a template; a filled-in value is at most "to review" (a real key there still shows).
    if (envExample) {
      const m = raw.match(ENV_ASSIGN);
      if (
        m?.[2] &&
        !PLACEHOLDER.test(m[2]) &&
        !DEV_DEFAULT.test(m[2]) &&
        m[2].length >= CONFIG_MIN_LEN &&
        shannon(m[2]) >= CONFIG_MIN_ENTROPY
      )
        hits.push({
          ruleId: "env-credential",
          line: i + 1,
          value: m[2],
          confidence: "review",
          reason: "example file",
        });
    }
    if (env) {
      const m = raw.match(ENV_ASSIGN);
      // `API_KEY_REGISTRATION_ID`, `KEY_VAULT_NAME`: identifiers and locations, not credentials.
      if (m?.[2] && !PLACEHOLDER.test(m[2]) && m[2].length >= 6 && !ENV_NOT_SECRET_NAME.test(m[1] ?? "")) {
        const v = m[2];
        const reason = testPath
          ? "test path"
          : GUID.test(v)
            ? "GUID (often an identifier)"
            : DEV_DEFAULT.test(v) || EXAMPLE_VALUE.test(v) || /^(your|change)/i.test(v)
              ? "dev default or placeholder"
              : undefined;
        hits.push({
          ruleId: "env-credential",
          line: i + 1,
          value: v,
          ...(reason ? { confidence: "review", reason } : { confidence: "high" }),
        });
      }
    }
  });
  return hits;
}

const finding = (h: Hit, path: string, line: number, commit: string | null, fp: string): SecretFinding => ({
  ruleId: h.ruleId,
  path,
  line,
  commit,
  fingerprint: fp,
  confidence: h.confidence,
  ...(h.reason ? { reason: h.reason } : {}),
});

export function allowed(allowlist: string[], path: string, fp: string): boolean {
  return allowlist.some((a) => a === fp || path === a || (a.endsWith("/") && path.startsWith(a)));
}

/** Max commits of history to read; keeps big repos bounded. */
export const HISTORY_COMMITS = 500;

/**
 * Working tree first, then the added lines of the last HISTORY_COMMITS commits on HEAD.
 * A value already found in the tree is not reported again from history.
 */
export async function findSecrets(
  files: FileIndex,
  read: (p: string) => Promise<string | null>,
  git: GitReader,
  allowlist: string[],
): Promise<SecretFinding[]> {
  const out: SecretFinding[] = [];
  const seen = new Set<string>();
  for (const path of files.all) {
    if (SKIP_FILES.test(path)) continue;
    const text = await read(path);
    if (!text) continue;
    for (const h of scanText(path, text)) {
      const fp = fingerprint(h.value);
      if (allowed(allowlist, path, fp) || seen.has(`${fp}:${path}`)) continue;
      seen.add(`${fp}:${path}`);
      out.push(finding(h, path, h.line, null, fp));
    }
  }
  const treeFps = new Set(out.map((s) => s.fingerprint));

  // A partial clone would fetch every old blob from the network: history is not scanned offline.
  if (git.hasCommits && !git.partialClone) {
    const log = await git.log([
      "-p",
      "-U0",
      "--no-ext-diff",
      "--no-renames",
      `--max-count=${HISTORY_COMMITS}`,
      "--format=@@commit %h",
    ]);
    let commit = "";
    let path = "";
    // Added lines of the current hunk: with -U0 they are contiguous, so a multi-line PEM block stays whole.
    let hunk: string[] = [];
    let hunkStart = 0;
    const flush = () => {
      if (hunk.length && path && !SKIP_FILES.test(path)) {
        for (const h of scanText(path, hunk.join("\n"))) {
          const fp = fingerprint(h.value);
          if (treeFps.has(fp) || allowed(allowlist, path, fp) || seen.has(`${fp}:${path}`)) continue;
          seen.add(`${fp}:${path}`);
          out.push(finding(h, path, Math.max(1, hunkStart + h.line - 1), commit, fp));
        }
      }
      hunk = [];
    };
    for (const raw of log.split("\n")) {
      if (raw.startsWith("@@commit ")) {
        flush();
        commit = raw.slice(9).trim();
      } else if (raw.startsWith("+++ ")) {
        flush();
        path = raw.startsWith("+++ b/") ? raw.slice(6) : "";
      } else if (raw.startsWith("@@ ")) {
        flush();
        hunkStart = Number(raw.match(/\+(\d+)/)?.[1] ?? 0);
      } else if (raw.startsWith("+")) hunk.push(raw.slice(1));
    }
    flush();
  }
  return out.sort(
    (a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.ruleId.localeCompare(b.ruleId),
  );
}
