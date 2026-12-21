import type { AiTool } from "../../core/index.js";

/**
 * AI tool → files that reveal it. Data, not code: refresh with the rule pack.
 * Sources: docs/research/scan-scorecard.md §2.3 C/E1 and E24, E28, E29, E38.
 */
export interface ToolSignature {
  tool: AiTool;
  /** gitignore-style globs. */
  files: string[];
  /** Regexes over workflow text that mean this tool runs in CI. */
  ciPatterns: RegExp[];
  /** Regexes over a commit's author line + message (trailers included). */
  commitPatterns: RegExp[];
  since: string;
  source: string;
}

export const TOOL_SIGNATURES: ToolSignature[] = [
  {
    tool: "claude-code",
    files: ["CLAUDE.md", "CLAUDE.local.md", ".claude/", ".mcp.json"],
    ciPatterns: [/anthropics\/claude-code-action/i, /\bclaude\s+(-p|--print)\b/],
    commitPatterns: [
      /co-authored-by:.*\bclaude\b/i,
      /noreply@anthropic\.com/i,
      /generated with \[?claude code/i,
    ],
    since: "2026.10",
    source: "https://code.claude.com/docs/en/memory",
  },
  {
    tool: "codex",
    files: [".codex/", "AGENTS.override.md"],
    ciPatterns: [/openai\/codex-action/i, /\bcodex\s+exec\b/],
    commitPatterns: [/chatgpt-codex-connector/i, /co-authored-by:.*\bcodex\b/i],
    since: "2026.10",
    source: "https://learn.chatgpt.com/docs/agent-approvals-security",
  },
  {
    tool: "copilot",
    files: [
      ".github/copilot-instructions.md",
      ".github/instructions/*.instructions.md",
      ".github/workflows/copilot-setup-steps.yml",
      ".github/prompts/",
    ],
    ciPatterns: [/copilot-setup-steps/],
    commitPatterns: [/copilot-swe-agent/i, /co-authored-by:.*\bcopilot\b/i],
    since: "2026.10",
    source:
      "https://github.blog/ai-and-ml/github-copilot/onboarding-your-ai-peer-programmer-setting-up-github-copilot-coding-agent-for-success/",
  },
  {
    tool: "cursor",
    files: [".cursor/", ".cursorrules", ".cursorignore", ".cursorindexingignore"],
    ciPatterns: [],
    commitPatterns: [/cursoragent@cursor\.com/i, /co-authored-by:.*\bcursor\b/i],
    since: "2026.10",
    source: "https://cursor.com/docs/enterprise/security-hardening",
  },
  {
    tool: "gemini",
    files: ["GEMINI.md", ".gemini/", ".geminiignore", ".aiexclude"],
    ciPatterns: [/google-github-actions\/run-gemini-cli/i],
    commitPatterns: [/gemini-code-assist/i, /co-authored-by:.*\bgemini\b/i],
    since: "2026.10",
    source: "https://github.com/google-gemini/gemini-cli",
  },
  {
    tool: "aider",
    files: [".aider.conf.yml", ".aiderignore", ".aider.model.settings.yml"],
    ciPatterns: [],
    commitPatterns: [/\baider:/i, /co-authored-by:.*\baider\b/i],
    since: "2026.10",
    source: "https://aider.chat/docs/git.html",
  },
  {
    tool: "windsurf",
    files: [".windsurfrules", ".windsurf/"],
    ciPatterns: [],
    commitPatterns: [/co-authored-by:.*\bwindsurf\b/i],
    since: "2026.10",
    source: "https://docs.windsurf.com",
  },
  {
    // AGENTS.md is read by several tools (Codex, Copilot, Cursor, Claude Code without CLAUDE.md), so it
    // does not prove which one is used.
    tool: "other",
    files: ["AGENTS.md", "opencode.json", ".opencode/"],
    ciPatterns: [],
    commitPatterns: [/co-authored-by:.*\bopencode\b/i, /\[bot\].*\b(devin|sweep|jules)\b/i],
    since: "2026.10",
    source: "https://agents.md/",
  },
];

/** Context files an agent may load (docs/research/scan-scorecard.md §2.3 C). */
export const CONTEXT_FILE_GLOBS = [
  "AGENTS.md",
  "AGENTS.override.md",
  "CLAUDE.md",
  ".claude/CLAUDE.md",
  "CLAUDE.local.md",
  "/.claude/rules/**/*.md",
  "/.github/copilot-instructions.md",
  "/.github/instructions/*.instructions.md",
  "/.cursor/rules/**",
  "/.cursorrules",
  "GEMINI.md",
  "/.windsurfrules",
];
