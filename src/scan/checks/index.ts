import type { ScanCheck } from "../types.js";
import { c1 } from "./context/c1-visibility.js";
import { c2 } from "./context/c2-commands.js";
import { c3 } from "./context/c3-paths.js";
import { c4 } from "./context/c4-length.js";
import { c5 } from "./context/c5-facts.js";
import { c6 } from "./context/c6-conflicts.js";
import { c7 } from "./context/c7-freshness.js";
import { c8 } from "./context/c8-generated.js";
import { c9 } from "./context/c9-hidden.js";
import { f3 } from "./cost/f3-context-weight.js";
import { f4 } from "./cost/f4-spend-controls.js";
import { f5 } from "./cost/f5-exposure.js";
import { e3 } from "./governance/e3-policy-doc.js";
import { e4 } from "./governance/e4-scope.js";
import { e5 } from "./governance/e5-scope-respected.js";
import { e6 } from "./governance/e6-attribution.js";
import { e7 } from "./governance/e7-managed.js";
import { d1 } from "./guardrails/d1-secrets.js";
import { d2 } from "./guardrails/d2-env-ignored.js";
import { d3 } from "./guardrails/d3-claude-settings.js";
import { d4 } from "./guardrails/d4-codex-config.js";
import { d5 } from "./guardrails/d5-mcp.js";
import { d6 } from "./guardrails/d6-hooks.js";
import { d7 } from "./guardrails/d7-codeowners.js";
import { d8 } from "./guardrails/d8-ci-hijack.js";
import { d9 } from "./guardrails/d9-ignore.js";
import { b1 } from "./legibility/b1-large-files.js";
import { b2 } from "./legibility/b2-hotspots.js";
import { b3 } from "./legibility/b3-functions.js";
import { b4 } from "./legibility/b4-monorepo.js";
import { b5 } from "./legibility/b5-readme.js";
import { b6 } from "./legibility/b6-decisions.js";
import { b7 } from "./legibility/b7-runtime.js";
import { a1 } from "./verification/a1-tests.js";
import { a2 } from "./verification/a2-commands.js";
import { a3 } from "./verification/a3-ci.js";
import { a4 } from "./verification/a4-types.js";
import { a5 } from "./verification/a5-lint.js";
import { a6 } from "./verification/a6-speed.js";
import { a7 } from "./verification/a7-coverage.js";
import { a8 } from "./verification/a8-env.js";

/**
 * Rule pack 2026.10, in report order. Not implemented yet:
 * - E1/E2, F1/F2 are inventory, not scored: see `inventory` and `cost` in the report.
 * - F6 local usage needs --machine (TODO M1.1).
 */
export const ALL_CHECKS: ScanCheck[] = [
  a1,
  a2,
  a3,
  a4,
  a5,
  a6,
  a7,
  a8,
  b1,
  b2,
  b3,
  b4,
  b5,
  b6,
  b7,
  c1,
  c2,
  c3,
  c4,
  c5,
  c6,
  c7,
  c8,
  c9,
  d1,
  d2,
  d3,
  d4,
  d5,
  d6,
  d7,
  d8,
  d9,
  e3,
  e4,
  e5,
  e6,
  e7,
  f3,
  f4,
  f5,
];
