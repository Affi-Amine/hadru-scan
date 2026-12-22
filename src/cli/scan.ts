import { access, mkdir, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import {
  ConfigError,
  type FxRate,
  type Grade,
  loadScanAnswers,
  type ScanAnswers,
  type ScanReport,
} from "../core/index.js";
import {
  type Brand,
  type Lang,
  renderPortfolio,
  renderPortfolioHtml,
  renderScorecard,
  renderScorecardHtml,
} from "../report/index.js";
import { answersTemplate, DEFAULT_FX, findRepos, isRepoRoot, scan, scanPortfolio } from "../scan/index.js";
import { findChrome, htmlToPdf, PDF_HELP } from "./pdf.js";
import { renderTerminal, useColor } from "./terminal.js";

export type ScanFormat = "md" | "html" | "pdf";

export interface ScanCliOptions {
  lang: Lang;
  out: string;
  usdTnd?: number;
  rateDate?: string;
  teamSize?: number;
  /** `--answers answers.yaml`. */
  answers?: string;
  /** md (default) writes Markdown only; html adds the HTML reports; pdf adds HTML + PDF. */
  format?: ScanFormat;
  brand?: Partial<Brand>;
  /** `--no-gitleaks` sets false: built-in secret rules only, even when gitleaks is on PATH. */
  gitleaks?: boolean;
  /** `--ci`: plain output, exit 1 below `minGrade`. */
  ci?: boolean;
  /** `--min-grade` (default C): the --ci threshold. Setting it turns the gate on, even without --ci. */
  minGrade?: Grade;
  /** `--markdown`: print the Markdown scorecard instead of the summary. */
  markdown?: boolean;
}

const GRADE_RANK: Record<Grade, number> = { A: 4, B: 3, C: 2, D: 1, F: 0 };

/** True when grade `g` is strictly worse than `min`. */
export function gradeBelow(g: Grade, min: Grade): boolean {
  return GRADE_RANK[g] < GRADE_RANK[min];
}

/** `--ci`: fail (exit 1) when the grade is below the threshold. */
/** `--ci`, or `--min-grade` on its own: a threshold nobody enforces would look like a passing gate. */
const gateOn = (opts: ScanCliOptions) => !!opts.ci || opts.minGrade !== undefined;

function ciGate(grade: Grade, opts: ScanCliOptions): void {
  if (!gateOn(opts)) return;
  const min = opts.minGrade ?? "C";
  if (!gradeBelow(grade, min)) return;
  console.error(`hadru-scan: grade ${grade} is below --min-grade ${min}`);
  process.exitCode = 1;
}

const LANGS = ["fr", "en"] as const;
const rel = (p: string) => relative(process.cwd(), p) || ".";
/** Relative when inside the current directory, absolute otherwise (no `../../..` chains). */
const shown = (p: string) => (rel(p).startsWith("..") ? p : rel(p));

/**
 * `--brand "Acme Conseil,#0f766e"`: a name, optionally followed by a comma and a `#rrggbb` accent
 * (white-label). `--brand none`: neutral report, no brand. Without `--brand`: Hadru.
 */
export function parseBrand(value: string): Partial<Brand> {
  if (/^none$/i.test(value.trim())) return { kind: "none" };
  if (/^hadru$/i.test(value.trim())) return { kind: "hadru" };
  const m = /^(.*?)(?:,\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}))?$/.exec(value.trim());
  const name = (m?.[1] ?? value).trim();
  return { ...(name ? { name } : {}), ...(m?.[2] ? { accent: m[2] } : {}) };
}

async function writeScan(dir: string, report: ScanReport, opts: ScanCliOptions): Promise<string[]> {
  await mkdir(dir, { recursive: true });
  const written = ["scan.json"];
  await writeFile(join(dir, "scan.json"), `${JSON.stringify(report, null, 2)}\n`);
  for (const lang of LANGS) {
    await writeFile(join(dir, `scorecard.${lang}.md`), renderScorecard(report, { lang }));
    written.push(`scorecard.${lang}.md`);
  }
  if (opts.format === "html" || opts.format === "pdf")
    for (const lang of LANGS) {
      await writeFile(
        join(dir, `scorecard.${lang}.html`),
        renderScorecardHtml(report, { lang, brand: opts.brand }),
      );
      written.push(`scorecard.${lang}.html`);
    }
  return written;
}

/** Prints each HTML report to PDF with a local Chrome, or explains how to save it by hand. */
async function writePdfs(htmlFiles: string[], lang: Lang): Promise<void> {
  const chrome = await findChrome();
  if (!chrome) {
    console.error(PDF_HELP[lang]);
    return;
  }
  for (const html of htmlFiles) {
    const pdf = html.replace(/\.html$/, ".pdf");
    try {
      const { bytes } = await htmlToPdf(chrome, html, pdf);
      console.error(`Wrote ${rel(pdf)} (${Math.round(bytes / 1024)} KB)`);
    } catch (err) {
      console.error(`PDF failed for ${rel(html)}: ${(err as Error).message.split("\n")[0]}`);
      console.error(PDF_HELP[lang]);
      return;
    }
  }
}

/**
 * `hadru-scan <path>`: read-only and offline, never runs repo code. Results go to `<out>/<scanId>/` (default
 * `.hx/scans` under the current directory), never into the scanned repo.
 */
export async function scanCommand(path: string, opts: ScanCliOptions): Promise<void> {
  const root = resolve(path);
  const fx: FxRate = opts.usdTnd
    ? {
        tndPerUsd: opts.usdTnd,
        date: opts.rateDate ?? new Date().toISOString().slice(0, 10),
        source: "--usd-tnd",
      }
    : DEFAULT_FX;
  const answers: ScanAnswers | null = opts.answers ? await loadScanAnswers(opts.answers) : null;
  const base = {
    lang: opts.lang,
    fx,
    exec: false,
    teamSize: opts.teamSize,
    answers,
    // undefined → use gitleaks when it is on PATH; false → `--no-gitleaks`.
    ...(opts.gitleaks === false ? { gitleaks: false } : {}),
  };
  const html = opts.format === "html" || opts.format === "pdf";

  const repos = (await isRepoRoot(root)) ? [] : await findRepos(root);
  if (repos.length >= 2) {
    const { portfolio, reports } = await scanPortfolio(root, repos, {
      ...base,
      onRepo: (p, i, n) => console.error(`[${i + 1}/${n}] ${rel(p)}`),
    });
    const dir = join(resolve(opts.out), portfolio.scanId);
    for (const r of reports) await writeScan(join(dir, "repos", r.repo.name), r, opts);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "portfolio.json"), `${JSON.stringify(portfolio, null, 2)}\n`);
    const scanned = new Set(reports.map((r) => r.repo.name));
    for (const lang of LANGS) {
      await writeFile(join(dir, `portfolio.${lang}.md`), renderPortfolio(portfolio, { lang }));
      if (html)
        await writeFile(
          join(dir, `portfolio.${lang}.html`),
          renderPortfolioHtml(portfolio, {
            lang,
            brand: opts.brand,
            link: (row) => (scanned.has(row.name) ? `repos/${row.name}/scorecard.${lang}.html` : null),
          }),
        );
    }
    console.log(renderPortfolio(portfolio, { lang: opts.lang }));
    console.error(
      `Wrote ${rel(dir)}/portfolio.{json,fr.md,en.md${html ? ",fr.html,en.html" : ""}} and one scorecard per repo`,
    );
    if (opts.format === "pdf") await writePdfs([join(dir, `portfolio.${opts.lang}.html`)], opts.lang);
    const worst = portfolio.rows.reduce<Grade>((w, row) => (gradeBelow(row.grade, w) ? row.grade : w), "A");
    ciGate(worst, opts);
    return;
  }

  const report = await scan(root, base);
  const dir = join(resolve(opts.out), report.scanId);
  const written = await writeScan(dir, report, opts);
  console.log(
    opts.markdown
      ? renderScorecard(report, { lang: opts.lang })
      : renderTerminal(report, {
          lang: opts.lang,
          color: useColor(process.env, process.stdout.isTTY ?? false, gateOn(opts)),
          reportDir: shown(dir),
        }),
  );
  console.error(`Wrote ${rel(dir)}/${written.join(", ")}`);
  if (opts.format === "pdf")
    await writePdfs(
      LANGS.map((l) => join(dir, `scorecard.${l}.html`)),
      opts.lang,
    );
  ciGate(report.overall.grade, opts);
}

/** `hadru-scan init-answers [file]`: writes the commented FR/EN questionnaire. Never overwrites without --force. */
export async function initAnswersCommand(file: string, opts: { force?: boolean }): Promise<void> {
  const path = resolve(file);
  const present = await access(path).then(
    () => true,
    () => false,
  );
  if (present && !opts.force) throw new ConfigError(`${rel(path)} already exists (use --force to overwrite)`);
  await writeFile(path, answersTemplate());
  console.error(`Wrote ${rel(path)}. Fill it in, then: hadru-scan <repo> --answers ${rel(path)}`);
}
