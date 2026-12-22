import type { Grade, ScanReport } from "../core/index.js";
import type { Lang } from "../report/i18n.js";
import { headline, L } from "../report/scorecard.js";

export interface TerminalOptions {
  lang: Lang;
  color: boolean;
  /** Where the full report was written; printed as the last line. */
  reportDir?: string;
}

const WIDTH = 72;
const BAR = 10;

const T = {
  en: { offline: "offline · nothing sent", fixes: "Top fixes", full: "Full report →" },
  fr: {
    offline: "hors ligne · rien n'est envoyé",
    fixes: "Corrections prioritaires",
    full: "Rapport complet →",
  },
} as const;

/** Colour only on a TTY, never with NO_COLOR (any value, https://no-color.org) or in --ci. */
export function useColor(env: NodeJS.ProcessEnv, isTTY: boolean, ci: boolean): boolean {
  return isTTY && !ci && env.NO_COLOR === undefined;
}

function painter(on: boolean) {
  const sgr = (code: number) => (s: string) => (on ? `\x1b[${code}m${s}\x1b[0m` : s);
  return { bold: sgr(1), dim: sgr(2), red: sgr(31), green: sgr(32), yellow: sgr(33) };
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

function effort([lo, hi]: [number, number]): string {
  if (hi < 1) return `${Math.round(lo * 60)}–${Math.round(hi * 60)} min`;
  return `${lo}–${hi} h`;
}

/** Compact stdout summary. Pure: the files on disk never depend on it. */
export function renderTerminal(r: ScanReport, opts: TerminalOptions): string {
  const p = painter(opts.color);
  const t = T[opts.lang];
  const m = L[opts.lang];
  const tint = (g: Grade | null) => (s: string) =>
    g === "A" || g === "B" ? p.green(s) : g === "C" ? p.yellow(s) : g ? p.red(s) : p.dim(s);

  const right = t.offline;
  const left = `hadru-scan  ${truncate(`${r.repo.name} @ ${r.repo.headCommit.slice(0, 7)}`, WIDTH - right.length - 14)}`;
  const gap = " ".repeat(Math.max(2, WIDTH - left.length - right.length));
  const lines = [`${p.bold(left)}${gap}${p.dim(right)}`, ""];

  const g = r.overall.grade;
  const { verdict } = headline(r, opts.lang);
  lines.push(` ${tint(g)(p.bold(` ${g} `))}  ${p.bold(`${Math.round(r.overall.score)}/100`)}   ${verdict}`);
  lines.push(p.dim("─".repeat(WIDTH)));

  const names = r.categories.map((c) => m.cats[c.category]);
  const pad = Math.max(...names.map((n) => n.length));
  r.categories.forEach((c, i) => {
    const filled = c.score === null ? 0 : Math.round(c.score / 10);
    const bar = "█".repeat(filled) + "░".repeat(BAR - filled);
    const score = c.score === null ? "n/a" : String(Math.round(c.score));
    lines.push(
      ` ${(names[i] ?? "").padEnd(pad)}  ${tint(c.grade)(bar)}  ${score.padStart(3)}  ${tint(c.grade)(c.grade ?? "")}`,
    );
  });

  if (r.topFixes.length > 0) {
    lines.push("", ` ${p.bold(t.fixes)}`);
    const titleMax = WIDTH - 26;
    r.topFixes.forEach((f, i) => {
      const title = truncate(f.title[opts.lang], titleMax).padEnd(titleMax);
      lines.push(
        ` ${i + 1} ${title}  ${effort(f.effortHours).padStart(10)}  ${p.green(`+${f.pointsGained}`)}`,
      );
    });
  }

  // The path gets its own line: it is copied, so it is never truncated.
  if (opts.reportDir) lines.push("", p.dim(` ${t.full}`), ` ${opts.reportDir}`);
  return `${lines.join("\n")}\n`;
}
