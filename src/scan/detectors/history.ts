import { createHash } from "node:crypto";
import type { AiTool, HistoryStats } from "../../core/index.js";
import type { GitReader } from "../git.js";
import { TOOL_SIGNATURES } from "./tools.js";

export const WINDOW_DAYS = 90;
/** Commits in the window for an author to count toward a team-size estimate. [opinion] */
export const REGULAR_COMMITS = 3;

export interface CommitInfo {
  sha: string;
  /** sha256 of the lower-cased author email. Never printed. */
  authorHash: string;
  bot: boolean;
  tools: AiTool[];
}

export interface HistoryFacts {
  stats: HistoryStats;
  commits: CommitInfo[];
  byTool: Partial<Record<AiTool, number>>;
}

const BOT = /\[bot\]|^bot@|noreply@github\.com$|dependabot|renovate/i;

/** Tools whose markers appear in a commit (author line, message, trailers). */
export function aiToolsInCommit(text: string): AiTool[] {
  return TOOL_SIGNATURES.filter((t) => t.commitPatterns.some((re) => re.test(text))).map((t) => t.tool);
}

/**
 * Commits and active authors in the 90 days before the HEAD commit (not before "now", so a re-scan of
 * the same commit is byte-identical). Identities are hashed in memory and only counts are kept.
 */
export async function readHistory(git: GitReader): Promise<HistoryFacts> {
  const empty: HistoryFacts = {
    stats: {
      available: false,
      windowEnd: null,
      commits90d: 0,
      aiMarkedCommits90d: 0,
      activeAuthors90d: 0,
      regularAuthors90d: 0,
      singleCommitAuthors90d: 0,
      aiAuthors90d: 0,
    },
    commits: [],
    byTool: {},
  };
  const head = await git.headDate();
  if (!head) return empty;
  const since = new Date(head.getTime() - WINDOW_DAYS * 86_400_000).toISOString();
  const out = await git.log([
    `--since=${since}`,
    `--until=${head.toISOString()}`,
    "--format=%H%x00%ae%x00%an%x00%B%x1e",
  ]);
  const commits: CommitInfo[] = [];
  for (const rec of out.split("\x1e")) {
    const [sha, email = "", name = "", body = ""] = rec.replace(/^\n/, "").split("\x00");
    if (!sha?.trim()) continue;
    const bot = BOT.test(email) || BOT.test(name);
    const tools = aiToolsInCommit(`${name} <${email}>\n${body}`);
    commits.push({
      sha: sha.trim(),
      authorHash: createHash("sha256").update(email.toLowerCase()).digest("hex"),
      bot,
      tools,
    });
  }
  const humans = commits.filter((c) => !c.bot);
  const authors = new Set(humans.map((c) => c.authorHash));
  const perAuthor = new Map<string, number>();
  for (const c of humans) perAuthor.set(c.authorHash, (perAuthor.get(c.authorHash) ?? 0) + 1);
  const counts = [...perAuthor.values()];
  const aiAuthors = new Set(humans.filter((c) => c.tools.length).map((c) => c.authorHash));
  const byTool: Partial<Record<AiTool, number>> = {};
  for (const c of commits) for (const t of c.tools) byTool[t] = (byTool[t] ?? 0) + 1;
  return {
    stats: {
      available: true,
      windowEnd: head.toISOString(),
      commits90d: commits.length,
      aiMarkedCommits90d: commits.filter((c) => c.tools.length).length,
      activeAuthors90d: authors.size,
      regularAuthors90d: counts.filter((n) => n >= REGULAR_COMMITS).length,
      singleCommitAuthors90d: counts.filter((n) => n === 1).length,
      aiAuthors90d: aiAuthors.size,
    },
    commits,
    byTool,
  };
}
