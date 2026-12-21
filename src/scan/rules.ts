import type { RuleMeta } from "../core/index.js";

/** Versioned, dated rule pack (docs/research/scan-scorecard.md, recommendation 10). Refresh monthly. */
export const RULE_PACK = { version: "2026.10", date: "2026-10-28" } as const;

export const HX_VERSION = "0.1.0";

/**
 * Evidence ids from docs/research/scan-scorecard.md §6. The date is the source's publication date when
 * the research doc gives one, else the date we read it (2026-10-27/28).
 */
const SOURCES = {
  E3: ["https://factory.com/news/agent-readiness", "2026-01-20"],
  E4: ["https://github.com/kodustech/agent-readiness", "2026-10-28"],
  E7: ["https://news.ycombinator.com/item?id=47419038", "2026-10-28"],
  E8: ["https://github.com/agent-sh/agnix", "2026-10-27"],
  E10: ["https://arxiv.org/abs/2602.11988", "2026-02-12"],
  E13: [
    "https://codescene.com/hubfs/whitepapers/AI-Ready-Code-How-Code-Health-Determines-AI-Performance.pdf",
    "2026-03-05",
  ],
  E14: ["https://arxiv.org/abs/2610.32578", "2026-10-23"],
  E15: ["https://arxiv.org/abs/2601.15195", "2026-10-28"],
  E17: ["https://arxiv.org/abs/2505.23419", "2026-10-28"],
  E19: ["https://arxiv.org/abs/2504.09246", "2026-10-28"],
  E20: ["https://arxiv.org/pdf/2609.09133", "2026-10-28"],
  E21: ["https://arxiv.org/abs/2507.09063", "2026-10-28"],
  E22: [
    "https://www.damiangalarza.com/posts/2026-03-25-four-patterns-that-separate-agent-ready-codebases/",
    "2026-03-25",
  ],
  E23: ["https://context7.com/guides/why-ai-coding-agents-use-outdated-apis", "2026-10-28"],
  E24: ["https://code.claude.com/docs/en/memory", "2026-10-28"],
  E26: ["https://openai.com/index/harness-engineering/", "2026-02-11"],
  E27: ["https://code.claude.com/docs/en/permission-modes", "2026-10-28"],
  E28: [
    "https://github.blog/ai-and-ml/github-copilot/onboarding-your-ai-peer-programmer-setting-up-github-copilot-coding-agent-for-success/",
    "2026-10-28",
  ],
  E29: ["https://learn.chatgpt.com/docs/agent-approvals-security", "2026-10-28"],
  E30: ["https://code.claude.com/docs/en/costs", "2026-10-28"],
  E33: [
    "https://dev.to/gitguardian/the-state-of-secrets-sprawl-2026-ai-service-leaks-surge-81-and-29m-secrets-hit-public-github-2bgj",
    "2026-03",
  ],
  E34: ["https://www.ssw.com.au/rules/attribute-ai-assisted-commits-with-co-authors", "2026-10-28"],
  E36: ["https://genai.owasp.org", "2025-12-09"],
  E38: ["https://cursor.com/docs/enterprise/security-hardening", "2026-10-28"],
  E39: ["https://appsecsanta.com/gitleaks", "2026-10-28"],
  E40: [
    "https://www.lapresse.tn/2026/10/11/le-dollar-poursuit-sa-hausse-face-au-dinar-tunisien-leuro-en-baisse/",
    "2026-10-22",
  ],
  E41: [
    "https://github.blog/news-insights/company-news/github-copilot-is-moving-to-usage-based-billing/",
    "2026-04-27",
  ],
  E50: ["https://iso42k.com/eu-ai-act-and-iso-42001", "2026-10-28"],
} as const satisfies Record<string, readonly [string, string]>;

export type SourceId = keyof typeof SOURCES;

export function rule(source: SourceId, since: string = RULE_PACK.version): RuleMeta {
  const [sourceUrl, sourceDate] = SOURCES[source];
  return { since, sourceUrl, sourceDate };
}
