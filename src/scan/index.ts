export { answersTemplate, declaredTools, restrictsAi, unmanagedTools } from "./answers.js";
export { ALL_CHECKS } from "./checks/index.js";
export { buildContext, type ContextOptions } from "./context.js";
export {
  formatGateReport,
  GATE_CHECKS,
  GATE_MAX_LINES,
  type GateCommand,
  type GateCommandResult,
  type GateOptions,
  type GateResult,
  type GateRunner,
  type GateRunResult,
  gateCommands,
  outputTail,
  runContextGate,
} from "./context-gate.js";
export { CARD_CAP_TND, DEFAULT_FX, devsCovered, estimateCost, PRICE_BANDS, SCORING_BAND } from "./cost.js";
export { FIX_CATALOG, pickTopFixes } from "./fixes.js";
export { findGitleaks, type GitleaksStatus, gitleaksSecrets, mergeSecrets } from "./gitleaks.js";
export { findRepos, isRepoRoot, type PortfolioOutcome, scanPortfolio } from "./portfolio.js";
export { HX_VERSION, RULE_PACK } from "./rules.js";
export { newScanId, type ScanRunOptions, scan } from "./scan.js";
export {
  CATEGORY_WEIGHTS,
  GRADE_CEILING,
  gradeOf,
  pointsIfFixed,
  RISK_POINTS,
  scoreFindings,
} from "./score.js";
export { fingerprint, SECRET_RULES } from "./secrets.js";
export type { CheckOutcome, CommandRunner, ScanCheck, ScanContext } from "./types.js";
