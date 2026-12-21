import type { Grade, PortfolioReport, PortfolioRow, ScanReport } from "../core/index.js";
import {
  FONT_BODY,
  FONT_HEAD,
  FONT_MONO,
  FONT_SYSTEM,
  FONT_SYSTEM_MONO,
  FONTS_LINK,
  GRADE_FILL,
  GRADE_ON,
  HADRU,
  meter,
  wordmark,
} from "./brand.js";
import { fmtNumber, fmtPct, fmtRate } from "./format.js";
import type { Lang } from "./i18n.js";
import {
  answerRows,
  capHasEffect,
  capLines,
  capReason,
  capSource,
  declaredGovernance,
  declaredSpendLines,
  evidenceRefs,
  fixLiftsCap,
  headline,
  L,
  ossReasonText,
  secretReason,
  secretScannerLine,
  toolRows,
} from "./scorecard.js";

/**
 * HTML scorecard: inline CSS and inline SVG, no script or image fetched, prints on A4 (summary on page 1,
 * every check after a page break). The default Hadru brand links its Google Fonts and falls back to
 * system fonts offline; `--brand "Name,#hex"` (white-label) and `--brand none` fetch nothing at all.
 * Like the Markdown, it holds metrics and paths only: secret values never reach a ScanReport, and every
 * string from the repo or the answers file is escaped.
 */

/** hadru: wordmark, purple accent, brand fonts. custom: white-label name + accent. none: neutral. */
export type BrandKind = "hadru" | "custom" | "none";

export interface Brand {
  kind: BrandKind;
  /** Shown in the header and footer of a custom brand. */
  name: string;
  /** `#rrggbb`. Darkened if needed so text in this colour keeps a 4.5:1 contrast on white. */
  accent: string;
}

/** Accent of a white-label brand without a colour, of `--brand none`, and of an invalid colour. */
export const NEUTRAL_ACCENT = "#334155";
export const DEFAULT_BRAND: Brand = { kind: "hadru", name: "Hadru", accent: HADRU.purple };
export const NO_BRAND: Brand = { kind: "none", name: "", accent: NEUTRAL_ACCENT };
/** Tool credit in report footers. */
export const GENERATED_BY = "hadru scan";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] as string);

/** Escapes, then renders the two Markdown marks our strings use: `code` and **bold**. */
const inline = (s: string) =>
  esc(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

// --- colour -------------------------------------------------------------------------------------------

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function rgb(hex: string): [number, number, number] {
  let h = hex.slice(1);
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio of `hex` against white. */
export function contrastOnWhite(hex: string): number {
  return 1.05 / (luminance(rgb(hex)) + 0.05);
}

/** A valid accent with ≥ 4.5:1 contrast on white: invalid input falls back, light colours are darkened. */
export function safeAccent(hex: string | undefined): string {
  if (!hex || !HEX.test(hex)) return NEUTRAL_ACCENT;
  let [r, g, b] = rgb(hex);
  const toHex = () => `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
  for (let i = 0; i < 40 && contrastOnWhite(toHex()) < 4.5; i++) {
    r *= 0.92;
    g *= 0.92;
    b *= 0.92;
  }
  return toHex();
}

/**
 * Bar fill per grade. The colours (brand book §5) run from pale A to dark F, and each grade also gets its
 * own texture (solid, vertical, diagonal, horizontal, dots), so a grayscale print still tells them apart.
 */
export function gradeFill(g: Grade): string {
  const c = GRADE_FILL[g];
  switch (g) {
    case "A":
      return c;
    case "B":
      return `repeating-linear-gradient(90deg,${c} 0 3px,#fff 3px 4px)`;
    case "C":
      return `repeating-linear-gradient(45deg,${c} 0 2px,#fff 2px 4px)`;
    case "D":
      return `repeating-linear-gradient(0deg,${c} 0 1.5px,#fff 1.5px 3px)`;
    case "F":
      return `radial-gradient(circle,#fff 0 0.9px,transparent 1.1px) 0 0/3px 3px,${c}`;
  }
}

// --- labels -------------------------------------------------------------------------------------------

const H = {
  fr: {
    kind: "Rapport de scan",
    repo: "Dépôt",
    scanned: "Scanné le",
    rules: "Règles",
    out100: "/100",
    tool: {
      "claude-code": "Claude Code",
      codex: "Codex",
      copilot: "GitHub Copilot",
      cursor: "Cursor",
      gemini: "Gemini",
      aider: "Aider",
      windsurf: "Windsurf",
      other: "Autre",
    } as Record<string, string>,
    weight: "poids",
    files: "Fichiers",
    aiCommits: "Commits IA 90 j",
    estimate: "Agentique typique",
    perYear: "TND/an",
    capMarker: "plafond carte",
    declaredMarker: "dépense déclarée",
    xCap: "× plafond",
    effort: "Effort",
    gain: "Gain",
    pts: "pts",
    file: "Fichier",
    answersHint: "Indication",
    footerMethod:
      "Méthode : contrôles déterministes sur les fichiers et l'historique git, sans exécuter le code. Pondérations v1 (opinion, non calibrées). Pas une certification.",
    offline: "Hors ligne, rien n'est envoyé.",
    page2: "Annexe",
    noEffect: "sans effet",
    source: "Source",
    status: "Statut",
    capsTitle: "Plafonds",
    uncapped: (n: string) => `score avant plafond : ${n}`,
    generatedBy: "Généré par",
    sources: "Sources des prix et du taux",
    portfolioLinks: "Cliquer sur un dépôt pour ouvrir son rapport.",
    noRepos: "Aucun dépôt.",
    error: "erreur",
    demoTag: "démo",
  },
  en: {
    kind: "Scan report",
    repo: "Repo",
    scanned: "Scanned",
    rules: "Rules",
    out100: "/100",
    tool: {
      "claude-code": "Claude Code",
      codex: "Codex",
      copilot: "GitHub Copilot",
      cursor: "Cursor",
      gemini: "Gemini",
      aider: "Aider",
      windsurf: "Windsurf",
      other: "Other",
    } as Record<string, string>,
    weight: "weight",
    files: "Files",
    aiCommits: "AI commits 90 d",
    estimate: "Typical agentic",
    perYear: "TND/year",
    capMarker: "card cap",
    declaredMarker: "declared spend",
    xCap: "× cap",
    effort: "Effort",
    gain: "Gain",
    pts: "pts",
    file: "File",
    answersHint: "Hint",
    footerMethod:
      "Method: deterministic checks on files and git history, without running the code. Weights v1 (opinion, not calibrated). Not a certification.",
    offline: "Offline, nothing sent.",
    page2: "Appendix",
    noEffect: "no effect",
    source: "Source",
    status: "Status",
    capsTitle: "Caps",
    uncapped: (n: string) => `score before cap: ${n}`,
    generatedBy: "Generated by",
    sources: "Price and rate sources",
    portfolioLinks: "Click a repo to open its report.",
    noRepos: "No repo.",
    error: "error",
    demoTag: "demo",
  },
} as const;

// --- CSS ----------------------------------------------------------------------------------------------

function css(brand: Brand): string {
  const hadru = brand.kind === "hadru";
  const [head, body, mono] = hadru
    ? [FONT_HEAD, FONT_BODY, FONT_MONO]
    : [FONT_SYSTEM, FONT_SYSTEM, FONT_SYSTEM_MONO];
  // Hadru: ink headings, purple as a mark only (brand book §3). White-label: headings in the accent.
  return `
:root{--accent:${brand.accent};--h2:${hadru ? HADRU.ink : "var(--accent)"};--ink:${HADRU.ink};--muted:${HADRU.slate};--line:${HADRU.ink300};--soft:${HADRU.ink100};--paper:${HADRU.white};--f-head:${head};--f-body:${body};--f-mono:${mono}}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:${HADRU.paper};color:var(--ink);font:8.2pt/1.34 var(--f-body)}
.sheet{width:210mm;max-width:100%;margin:12px auto;background:var(--paper);box-shadow:0 0 0 1px var(--line)}
.page{padding:12mm 13mm 10mm}
.page+.page{border-top:1px dashed var(--line)}
h1{font:600 15pt/1.15 var(--f-head);letter-spacing:-.01em;margin:0;white-space:nowrap}
h2{font:600 8.2pt/1.3 var(--f-head);letter-spacing:.06em;text-transform:uppercase;color:var(--h2);margin:0 0 4px;padding-bottom:2px;border-bottom:1px solid var(--line)}
h3{font:600 9pt/1.25 var(--f-head);margin:0 0 2px}
p{margin:0 0 3px}
code{font:7.6pt/1.3 var(--f-mono);background:var(--soft);padding:0 2px;border-radius:2px;overflow-wrap:anywhere}
a{color:var(--accent)}
table{border-collapse:collapse;width:100%}
th,td{text-align:left;vertical-align:top;padding:2px 4px;border-bottom:1px solid ${HADRU.ink200}}
th{font-size:7.4pt;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.03em}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.muted{color:var(--muted)}
.small{font-size:7.6pt}
section{margin-top:5px;break-inside:avoid}
.top{position:relative;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:1.5px solid var(--ink);padding-bottom:6px}
.top::after{content:"";position:absolute;right:0;bottom:-4.5px;width:3px;height:9px;background:var(--accent)}
.brandrow{display:flex;align-items:flex-end;gap:5mm}
.wordmark{display:block;flex:none;width:30mm;height:auto}
.brand{font:700 9pt var(--f-head);color:var(--accent);letter-spacing:.02em}
.kind{font:500 7.2pt var(--f-mono);text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.meta{text-align:right;font-size:7.6pt;color:var(--muted)}
.meta strong{color:var(--ink)}
.hero{display:flex;gap:14px;align-items:center;margin-top:6px}
.grade{flex:none;width:23mm;height:23mm;border-radius:2px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px}
.grade .letter{font:700 30pt/1 var(--f-head)}
.grade .score{font:600 10pt/1 var(--f-mono)}
.grade .score small{font-size:7pt;font-weight:400;opacity:.85}
.meter{display:inline-grid;grid-template-columns:repeat(5,5px);gap:1.5px}
.meter i{height:8px;border:1px solid currentColor}
.meter i.on{background:currentColor}
.verdict .label{font:500 7.2pt var(--f-mono);text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin:0}
.verdict .sentence{font:600 11.5pt/1.25 var(--f-head);margin:2px 0 2px}
.verdict .why{font-size:9pt;line-height:1.3;margin:0 0 4px}
.verdict .why b{font-weight:600}
.cap{display:inline-block;border:1.5px solid var(--ink);border-radius:3px;padding:1px 6px;font-weight:600;font-size:8pt}
.cap.off{border:1px dashed var(--line);color:var(--muted);font-weight:400}
.demo{display:inline-block;margin-left:6px;font-size:7pt;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border:1px solid var(--ink);border-radius:2px;padding:0 4px;color:var(--ink);vertical-align:1px}
.demonote{font-size:7.4pt;color:var(--muted);margin-top:2px}
.cats table{table-layout:fixed}
.cats td{border:0;padding:1px 4px;vertical-align:middle}
.cats .help{font-size:7.4pt;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar{position:relative;height:9px;background:var(--paper);border:1px solid ${HADRU.ink400};border-radius:2px;overflow:hidden}
.bar>span{position:absolute;left:0;top:0;bottom:0;border-right:1.5px solid var(--ink)}
.bar .tick{position:absolute;top:0;bottom:0;border-left:1px dotted ${HADRU.slate}}
.badge{display:inline-block;min-width:16px;text-align:center;font:700 8pt var(--f-head);border-radius:2px;padding:0 3px}
.badge.na{background:#fff;color:var(--muted);border:1px solid var(--line)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}
.grid2>section{margin-top:5px}
.costbig{font:600 11.5pt var(--f-head)}
.scen{table-layout:fixed}
.scen td,.scen th{padding:1px 3px}
.gauge{position:relative;height:22px;margin:14px 0 16px}
.gauge .track{position:absolute;left:0;right:0;top:8px;height:6px;background:var(--soft);border:1px solid ${HADRU.ink400}}
.gauge .range{position:absolute;top:6px;height:10px;background:${HADRU.slate};border:1px solid var(--ink)}
.gauge .capline{position:absolute;top:-2px;height:26px;border-left:2px dashed var(--ink)}
.gauge .declared{position:absolute;top:2px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:8px solid var(--accent);margin-left:-5px}
.gauge .lbl{position:absolute;font-size:6.8pt;white-space:nowrap;color:var(--ink)}
.gauge .lbl.t{top:-12px}
.gauge .lbl.b{top:24px}
.warn{font-weight:600}
.warn::before{content:"⚠ "}
.tools{table-layout:fixed}
ul{margin:2px 0;padding-left:14px}
li{margin:1px 0}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}
.card{border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:2px;padding:5px 6px;display:flex;flex-direction:column;gap:3px}
.card .n{font:700 10pt var(--f-mono);color:var(--accent);margin-right:4px}
.card .act{font-size:8pt;color:var(--muted)}
.card dl{display:grid;grid-template-columns:auto 1fr;gap:1px 6px;margin:auto 0 0;font-size:7.8pt}
.card dt{color:var(--muted)}
.card dd{margin:0;font-weight:600}
.unseen{border:1.5px dashed var(--ink);border-radius:2px;padding:6px 8px}
.unseen h2{border:0;padding:0}
.unseen ol{margin:2px 0 3px;padding-left:16px}
.declared-tag{display:inline-block;font-size:6.8pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;border:1px solid var(--ink);border-radius:2px;padding:0 3px;vertical-align:1px}
.answers{table-layout:fixed}
.answers td{border-bottom:1px dotted var(--line);padding:1px 4px}
footer{margin-top:6px;padding-top:4px;border-top:1px solid var(--line);font-size:7pt;color:var(--muted)}
footer strong{color:var(--ink)}
.st{white-space:nowrap;font-weight:600}
.appendix table{font-size:7.8pt}
.appendix h2{margin-top:8px}
.appendix tr{break-inside:avoid}
@page{size:A4;margin:10mm 0 10mm}
@media print{
  body{background:#fff}
  .sheet{width:auto;margin:0;box-shadow:none}
  .page{padding:0 13mm}
  .page+.page{border:0;break-before:page}
  a{color:inherit;text-decoration:none}
}
`;
}

// --- shared pieces ------------------------------------------------------------------------------------

function gradeBadge(g: Grade | null, na: string): string {
  return g
    ? `<span class="badge" style="background:${GRADE_FILL[g]};color:${GRADE_ON[g]}">${g}</span>`
    : `<span class="badge na">${esc(na)}</span>`;
}

const STATUS_MARK: Record<string, string> = { pass: "✓", partial: "◐", fail: "✗", "n/a": "–", error: "!" };

const hours = (lang: Lang, [a, b]: [number, number]) => {
  const f = (n: number) => fmtNumber(n, lang, 2).replace(/[,.]?0+$/, "");
  return a === b ? `${f(a)} h` : `${f(a)}–${f(b)} h`;
};

function doc(lang: Lang, title: string, brand: Brand, body: string): string {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="${GENERATED_BY}">
<title>${esc(title)}</title>
${brand.kind === "hadru" ? `${FONTS_LINK}\n` : ""}<style>${css(brand)}</style>
</head>
<body>
<main class="sheet">
${body}
</main>
</body>
</html>
`;
}

function footer(
  r: { generatedAt: string; hxVersion?: string; rulePack?: { version: string; date: string } },
  brand: Brand,
  lang: Lang,
  extra = "",
): string {
  const h = H[lang];
  const parts = [
    `${h.scanned} <strong>${esc(r.generatedAt.slice(0, 10))}</strong>`,
    r.hxVersion ? `hadru ${esc(r.hxVersion)}` : "",
    r.rulePack ? `${h.rules} ${esc(r.rulePack.version)} (${esc(r.rulePack.date)})` : "",
    `<strong>${h.offline}</strong>`,
  ].filter(Boolean);
  // Neutral reports carry no brand, not even the tool credit; the version above still says what made it.
  const credit =
    brand.kind === "none"
      ? ""
      : ` · ${h.generatedBy} ${esc(brand.kind === "custom" ? brand.name : GENERATED_BY)}`;
  return `<footer><p>${h.footerMethod}${extra ? ` ${extra}` : ""} ${parts.join(" · ")}${credit}</p></footer>`;
}

/** Left side of a page header: the wordmark (Hadru), the white-label name, or nothing (neutral). */
function brandBlock(brand: Brand, kind: string, title: string, demo = ""): string {
  const kindLine = kind ? `<div class="kind">${esc(kind)}${brand.kind === "custom" ? "" : demo}</div>` : "";
  const h1 = `<h1>${esc(title)}</h1>`;
  if (brand.kind === "hadru") return `<div class="brandrow">${wordmark()}<div>${kindLine}${h1}</div></div>`;
  if (brand.kind === "custom")
    return `<div><div class="brand">${esc(brand.name)}${demo}</div>${kindLine}${h1}</div>`;
  return `<div>${kindLine}${h1}</div>`;
}

// --- scorecard ----------------------------------------------------------------------------------------

export interface HtmlOptions {
  lang: Lang;
  brand?: Partial<Brand>;
  /** Marks the report as demo data (fictitious project) in the header. */
  demo?: boolean;
}

/** No brand options → Hadru; `kind: "none"` → neutral; a name and/or accent → white-label. */
export function resolveBrand(b: Partial<Brand> | undefined): Brand {
  if (b?.kind === "none") return NO_BRAND;
  const name = b?.name?.trim();
  if (b?.kind === "hadru" || (!name && !b?.accent)) return DEFAULT_BRAND;
  return { kind: "custom", name: name || GENERATED_BY, accent: safeAccent(b?.accent) };
}

export function renderScorecardHtml(r: ScanReport, opts: HtmlOptions): string {
  const { lang } = opts;
  const brand = resolveBrand(opts.brand);
  const m = L[lang];
  const h = H[lang];
  const sha = r.repo.headCommit === "none" ? "none" : r.repo.headCommit.slice(0, 7);
  const sep = lang === "fr" ? " : " : ": ";

  // Header + hero
  const head = headline(r, lang);
  // A cap that lowered the grade is boxed; one that changed nothing is a muted aside.
  const caps = capLines(r, lang)
    .map((c) =>
      c.effective
        ? `<p><span class="cap">${inline(c.text)}</span> <span class="muted small">${esc(h.uncapped(fmtNumber(r.overall.uncappedScore, lang)))}</span></p>`
        : `<p><span class="cap off">${inline(c.text)}</span></p>`,
    )
    .join("");
  const demo = opts.demo ? `<span class="demo">${esc(h.demoTag)}</span>` : "";
  const header = `<header class="top">
  ${brandBlock(brand, h.kind, m.title, demo)}
  <div class="meta">${h.repo} <strong>${esc(r.repo.name)}</strong> @ <code>${esc(sha)}</code><br>${h.scanned} ${esc(r.generatedAt.slice(0, 10))} · ${h.rules} ${esc(r.rulePack.version)}${opts.demo ? `<div class="demonote">${esc(m.demo)}</div>` : ""}</div>
</header>
<div class="hero">
  <div class="grade" style="background:${GRADE_FILL[r.overall.grade]};color:${GRADE_ON[r.overall.grade]}" aria-label="${esc(m.overall)} ${r.overall.grade}">
    <span class="letter">${r.overall.grade}</span>
    <span class="score">${fmtNumber(r.overall.score, lang)}<small>${h.out100}</small></span>
    ${meter(r.overall.grade)}
  </div>
  <div class="verdict">
    <p class="label">${esc(m.overall)} · ${esc(m.confidence)}${sep}${esc(m.conf[r.overall.confidence])}</p>
    <p class="sentence">${esc(head.verdict)}</p>
    <p class="why">${head.weakest ? `<b>${esc(m.weakest)} (${esc(head.weakest.name)})${sep}</b>${esc(head.weakest.sentence)}` : esc(m.sentence.none)}</p>
    ${caps}
  </div>
</div>`;

  // Categories
  const catRows = r.categories
    .map((c) => {
      const pct = c.score ?? 0;
      const fill = c.grade ? gradeFill(c.grade) : "transparent";
      return `<tr><td class="name"><strong>${esc(m.cats[c.category])}</strong></td><td class="help">${esc(m.catHelp[c.category])}</td>
<td><div class="bar" role="img" aria-label="${c.score === null ? m.na : fmtNumber(c.score, lang)}/100"><span style="width:${pct}%;background:${fill}"></span><i class="tick" style="left:60%"></i><i class="tick" style="left:80%"></i></div></td>
<td class="num">${gradeBadge(c.grade, m.na)}</td><td class="num">${c.score === null ? m.na : fmtNumber(c.score, lang)}</td>
<td class="num muted small">${h.weight} ${c.weight}</td><td class="muted small">${esc(m.conf[c.confidence])}</td></tr>`;
    })
    .join("");
  const assumed = r.findings.flatMap((f) => (f.assumptions ?? []).map((a) => `${f.checkId} ${a[lang]}`));
  const cats = `<section class="cats"><h2>${esc(m.byCategory)}</h2><table><colgroup><col style="width:43mm"><col style="width:62mm"><col><col style="width:8mm"><col style="width:8mm"><col style="width:14mm"><col style="width:14mm"></colgroup>${catRows}</table>${
    assumed.length
      ? `<p class="small muted">${esc(m.assumptions)}${sep}${esc(assumed.slice(0, 3).join(" ; "))}${assumed.length > 3 ? " …" : ""}</p>`
      : ""
  }</section>`;

  // Tools
  const hist = r.inventory.history;
  // One row per tool: what the repo shows (files, AI commits) plus what was declared (billing, seats).
  const toolList = toolRows(r, lang);
  const toolRowsHtml = toolList.slice(0, 7).map((t) => {
    const files = [...t.files.slice(0, 2), ...t.ciBots.slice(0, 1)];
    const more = t.files.length + t.ciBots.length - files.length;
    const seen = files.length
      ? `${files.map((f) => `<code>${esc(f)}</code>`).join(" ")}${more > 0 ? ` <span class="muted">+${more}</span>` : ""}`
      : "";
    const declared = t.declared
      ? `<span class="declared-tag">${esc(m.declaredTag)}</span> ${esc(t.declared)}`
      : "";
    const name = t.detected ? (h.tool[t.tool] ?? t.tool) : t.tool;
    return `<tr><td>${esc(name)}</td><td>${[seen, declared].filter(Boolean).join("<br>") || "—"}</td><td class="num">${t.aiCommits90d ?? "—"}</td></tr>`;
  });
  const mcp = r.inventory.mcpServers;
  const badMcp = mcp.filter((s) => !s.pinned || s.literalSecretsInEnv || s.transport !== "stdio").length;
  const anyDeclared = toolList.some((t) => t.declared);
  const tools = `<section><h2>${esc(anyDeclared ? m.toolsDeclared : m.tools)}</h2>${
    toolRowsHtml.length
      ? `<table class="tools"><colgroup><col style="width:21mm"><col><col style="width:25mm"></colgroup><thead><tr><th>${esc(m.toolCols[0])}</th><th>${h.files}</th><th class="num">${h.aiCommits}</th></tr></thead><tbody>${toolRowsHtml.join("")}</tbody></table>`
      : `<p>${esc(m.noTools)}</p>`
  }<p class="small">${esc(
    hist.available && hist.commits90d
      ? m.aiCommits(
          fmtPct(hist.aiMarkedCommits90d / hist.commits90d, lang),
          hist.aiMarkedCommits90d,
          hist.commits90d,
        )
      : m.noHistory,
  )}${mcp.length ? ` ${esc(m.mcp(mcp.length, badMcp))}` : ""}</p><p class="small muted">${esc(m.absence)}</p></section>`;

  // Cost
  const cost = `<section><h2>${esc(m.cost)}</h2>${costBox(r, lang)}</section>`;

  // Governance
  const e5 = r.findings.find((f) => f.checkId === "E5");
  const govLines: string[] = [
    `<p>${esc(m.scope)}${sep}${r.repo.scope === "unknown" ? inline(m.scopeUnknown) : `<code>${esc(r.repo.scope)}</code>`}</p>`,
  ];
  if (e5?.status === "fail" && e5.confidence !== "declared")
    govLines.push(`<p class="warn">${esc(m.violation.replace(/^⚠\s*/, ""))}</p>`);
  for (const g of declaredGovernance(r, lang))
    govLines.push(
      `<p${g.warn ? ' class="warn"' : ""}>${esc(g.text.replace(/^⚠\s*/, ""))} <span class="declared-tag">${esc(m.declaredTag)}</span></p>`,
    );
  govLines.push(`<p class="small muted">${esc(m.iso)}</p>`);
  const gov = `<section><h2>${esc(m.gov)}</h2>${govLines.join("")}</section>`;

  // Fixes
  const fixes = `<section><h2>${esc(m.fixes)}</h2>${
    r.topFixes.length
      ? `<div class="cards">${r.topFixes
          .map((f, i) => {
            const gain = `${f.pointsGained > 0 ? `+${fmtNumber(f.pointsGained, lang, 1).replace(/[,.]0$/, "")} ${h.pts}` : "0"}${fixLiftsCap(r, f) ? ` (${m.capLifted})` : ""}`;
            return `<div class="card"><h3><span class="n">${i + 1}</span>${inline(f.title[lang])}</h3>
<p class="act">${inline(f.action[lang])}${f.measureWithEval ? `, ${inline(m.measure)}` : ""}</p>
<dl><dt>${h.file}</dt><dd>${f.paths.map((p) => `<code>${esc(p)}</code>`).join(" ") || "—"}</dd><dt>${h.effort}</dt><dd>${hours(lang, f.effortHours)}</dd><dt>${h.gain}</dt><dd>${esc(gain)}</dd></dl></div>`;
          })
          .join("")}</div>`
      : `<p>${esc(m.noFixes)}</p>`
  }</section>`;

  // Can't see / declared answers
  const answers = answerRows(r, lang);
  const missing = answers.filter((a) => a.value === null);
  let unseen: string;
  if (missing.length === answers.length) {
    unseen = `<section class="unseen"><h2>${esc(m.cantSee)}</h2><p class="small">${esc(m.cantSeeIntro)}</p><ol class="small">${answers
      .map((a) => `<li>${esc(a.question)}</li>`)
      .join("")}</ol><p class="small">${inline(m.cantSeeHow)}</p></section>`;
  } else {
    unseen = `<section class="unseen"><h2>${esc(m.answersTitle)} <span class="declared-tag">${esc(m.declaredTag)}</span></h2><table class="answers small"><colgroup><col style="width:52%"><col></colgroup>${answers
      .map(
        (a) =>
          `<tr><td>${esc(a.question)}</td><td><strong>${a.value === null ? `<span class="muted">${esc(m.unanswered)}</span>` : esc(a.value)}</strong></td></tr>`,
      )
      .join(
        "",
      )}</table><p class="small muted">${esc(m.answersNote)}${missing.length ? ` ${inline(m.cantSeeHow)}` : ""}</p></section>`;
  }

  const summary = `<section class="page summary" style="margin-top:0">
${header}
${cats}
<div class="grid2"><div>${tools}${gov}</div>${cost}</div>
${fixes}
${unseen}
${footer(r, brand, lang)}
</section>`;

  return doc(lang, `${m.title}${sep}${r.repo.name}`, brand, `${summary}\n${appendix(r, lang, brand)}`);
}

function costBox(r: ScanReport, lang: Lang): string {
  const m = L[lang];
  const h = H[lang];
  const c = r.cost;
  const out: string[] = [];
  const range = (lo: number, hi: number, d = 0) =>
    lo === hi ? fmtNumber(lo, lang, d) : `${fmtNumber(lo, lang, d)}–${fmtNumber(hi, lang, d)}`;
  const typical = c.scenarios.find((s) => s.id === "agentic-typical");
  const d = c.declaredSpend;
  if (c.openSource)
    out.push(
      `<p class="small">${inline(m.openSource(c.openSource.reasons.map((x) => ossReasonText(x, lang)).join("; "), c.activeAuthors90d))}</p>`,
    );
  else if (c.teamSize && c.scenarios.length) {
    const who =
      c.teamSizeSource === "flag"
        ? m.teamFlag(c.teamSize)
        : c.teamSizeSource === "declared"
          ? m.teamDeclared(c.teamSize)
          : m.teamEstimate(c.teamSize, c.activeAuthors90d);
    if (typical)
      out.push(
        `<p><span class="costbig">${range(typical.tndPerYear[0], typical.tndPerYear[1])} ${h.perYear}</span> <span class="muted">· ${h.estimate} · ${range(typical.capMultiple[0], typical.capMultiple[1], 1)} ${h.xCap}</span></p>`,
      );
    // Gauge: card cap line, typical range, declared spend marker, on one linear scale.
    if (typical) {
      const max = Math.max(typical.tndPerYear[1], c.cardCapTnd, d?.tndPerYear ?? 0) * 1.08;
      const pct = (x: number) => Math.min(100, (x / max) * 100).toFixed(1);
      const capLeft = pct(c.cardCapTnd);
      // Keep labels inside the box: start at the mark near the left edge, end at it near the right edge.
      const anchor = (p: string, centred: boolean) =>
        Number(p) < 20
          ? `transform:translateX(${centred ? "-5px" : "0"})`
          : Number(p) > 75
            ? "transform:translateX(-100%)"
            : centred
              ? "transform:translateX(-50%)"
              : "";
      out.push(`<div class="gauge" role="img" aria-label="${esc(h.capMarker)}">
<div class="track"></div>
<div class="range" style="left:${pct(typical.tndPerYear[0])}%;width:${(Number(pct(typical.tndPerYear[1])) - Number(pct(typical.tndPerYear[0]))).toFixed(1)}%"></div>
<div class="capline" style="left:${capLeft}%"></div>
<span class="lbl b" style="left:${capLeft}%;${anchor(capLeft, false)}">${esc(h.capMarker)} ${fmtNumber(c.cardCapTnd, lang)}</span>
${d ? `<div class="declared" style="left:${pct(d.tndPerYear)}%"></div><span class="lbl t" style="left:${pct(d.tndPerYear)}%;${anchor(pct(d.tndPerYear), true)}">${esc(h.declaredMarker)} ${fmtNumber(d.tndPerYear, lang)}</span>` : ""}
</div>`);
    }
    out.push(
      // USD per developer is in the appendix; the summary keeps TND and the cap multiple.
      `<table class="small scen"><colgroup><col><col style="width:30%"><col style="width:17%"></colgroup><thead><tr><th>${esc(m.costCols[0])}</th><th class="num">${esc(m.costCols[2])}</th><th class="num">${h.xCap}</th></tr></thead><tbody>${c.scenarios
        .map(
          (s) =>
            `<tr><td>${esc(s.label[lang])}</td><td class="num">${range(s.tndPerYear[0], s.tndPerYear[1])}</td><td class="num">${range(s.capMultiple[0], s.capMultiple[1], 1)}</td></tr>`,
        )
        .join("")}</tbody></table>`,
    );
    const notes = [who];
    if (typical) {
      const per = (usd: number) => c.cardCapTnd / (usd * 12 * c.fx.tndPerUsd);
      notes.push(m.covers(range(per(typical.usdPerDevMonth[1]), per(typical.usdPerDevMonth[0]), 1)));
    }
    out.push(`<p class="small">${notes.map(inline).join(" ")}</p>`);
  } else out.push(`<p class="small">${inline(m.noAuthors)}</p>`);
  const spend = declaredSpendLines(r, lang);
  if (spend.length)
    out.push(
      `<p class="small"><span class="declared-tag">${esc(m.declaredTag)}</span> ${spend.map(esc).join(" ")}</p>`,
    );
  out.push(
    `<p class="small muted">${esc(m.capLine(fmtNumber(c.cardCapTnd, lang), capSource(c.cardCapSource, lang)))} ${esc(m.fx(fmtRate(c.fx.tndPerUsd, lang), c.fx.date, c.fx.source))}</p>`,
  );
  return out.join("");
}

function appendix(r: ScanReport, lang: Lang, brand: Brand): string {
  const m = L[lang];
  const h = H[lang];
  const sep = lang === "fr" ? " : " : ": ";
  const parts: string[] = [
    `<header class="top">${brandBlock(brand, "", m.appendix)}<div class="meta">${h.repo} <strong>${esc(r.repo.name)}</strong> @ <code>${esc(r.repo.headCommit.slice(0, 7))}</code></div></header>`,
  ];

  if (r.overall.capsApplied.length)
    parts.push(
      `<h2>${h.capsTitle}</h2><ul>${r.overall.capsApplied.map((c) => `<li>${c.checkId} → ${c.grade} (${esc(capReason(r, c.checkId, lang))})${capHasEffect(r, c) ? "" : ` <span class="muted">· ${h.noEffect}</span>`}</li>`).join("")}</ul>`,
    );

  // Secrets: path and line only; the value column is always a mask.
  const sec = r.inventory.secrets;
  const scanner = secretScannerLine(r, lang);
  if (sec.length) {
    parts.push(
      `<h2>${esc(m.secrets)}</h2><table><thead><tr>${m.secretCols.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${sec
        .slice(0, 25)
        .map(
          (s) =>
            `<tr><td><code>${esc(`${s.path}:${s.line}`)}</code>${s.commit ? ` <span class="muted">(${esc(m.history)} ${esc(s.commit)})</span>` : ""}</td><td>${esc(s.confidence === "high" ? s.ruleId : `${s.ruleId} (${m.toReview}${sep}${secretReason(s.reason, lang)})`)}</td><td><code>****</code></td><td style="white-space:nowrap"><code>${esc(s.fingerprint)}</code></td></tr>`,
        )
        .join(
          "",
        )}${sec.length > 25 ? `<tr><td colspan="4">+${sec.length - 25}</td></tr>` : ""}</tbody></table>${
        sec.some((s) => s.confidence !== "high") ? `<p class="small muted">${esc(m.reviewNote)}</p>` : ""
      }${scanner ? `<p class="small muted">${esc(scanner)}</p>` : ""}`,
    );
  }

  const rows = r.findings
    .map((f) => {
      const where = evidenceRefs(f.evidence)
        .map((ref) => `<code>${esc(ref)}</code>`)
        .join(" ");
      const detail = [
        f.confidence === "declared" ? `<span class="declared-tag">${esc(m.declaredTag)}</span>` : "",
        f.summary ? esc(f.summary[lang]) : "",
        ...(f.assumptions ?? []).map((a) => `<em>${esc(m.assumed)}${sep}${esc(a[lang])}</em>`),
        where,
      ]
        .filter(Boolean)
        .join(" · ");
      let host = f.rule.sourceUrl;
      try {
        host = new URL(f.rule.sourceUrl).hostname.replace(/^www\./, "");
      } catch {
        // keep the raw URL
      }
      return `<tr><td>${esc(f.checkId)}</td><td>${inline(f.title[lang])}</td><td class="st">${STATUS_MARK[f.status] ?? ""} ${esc(m.status[f.status] ?? f.status)}</td><td class="num">${f.score === null ? m.na : fmtNumber(f.score, lang, 1).replace(/[,.]0$/, "")}</td><td>${detail}</td><td class="small"><a href="${esc(f.rule.sourceUrl)}">${esc(host)}</a><br><span class="muted">${esc(f.rule.sourceDate)}</span></td></tr>`;
    })
    .join("");
  parts.push(
    `<h2>${esc(m.appendix)}</h2><table><thead><tr>${m.appCols.map((x, i) => `<th${i === 3 ? ' class="num"' : ""}>${esc(x)}</th>`).join("")}<th>${h.source}</th></tr></thead><tbody>${rows}</tbody></table>`,
  );

  const range = (lo: number, hi: number, d = 0) =>
    lo === hi ? fmtNumber(lo, lang, d) : `${fmtNumber(lo, lang, d)}–${fmtNumber(hi, lang, d)}`;
  if (r.cost.scenarios.length)
    parts.push(
      `<h2>${esc(m.cost)}</h2><table><thead><tr>${m.costCols.map((x, i) => `<th${i ? ' class="num"' : ""}>${esc(x)}</th>`).join("")}</tr></thead><tbody>${r.cost.scenarios
        .map(
          (s) =>
            `<tr><td>${esc(s.label[lang])}</td><td class="num">${range(s.usdPerDevMonth[0], s.usdPerDevMonth[1])}</td><td class="num">${range(s.tndPerYear[0], s.tndPerYear[1])}</td><td class="num">${range(s.capMultiple[0], s.capMultiple[1], 1)}</td></tr>`,
        )
        .join("")}</tbody></table>`,
    );
  const srcs = r.cost.scenarios.map(
    (s) =>
      `<li>${esc(s.label[lang])}${sep}<a href="${esc(s.sourceUrl)}">${esc(s.sourceUrl)}</a> (${esc(s.sourceDate)})</li>`,
  );
  srcs.push(
    `<li>${esc(m.fx(fmtRate(r.cost.fx.tndPerUsd, lang), r.cost.fx.date, r.cost.fx.source))} ${esc(m.capLine(fmtNumber(r.cost.cardCapTnd, lang), capSource(r.cost.cardCapSource, lang)))}</li>`,
  );
  parts.push(`<h2>${h.sources}</h2><ul class="small">${srcs.join("")}</ul>`);
  parts.push(footer(r, brand, lang));
  return `<section class="page appendix">${parts.join("\n")}</section>`;
}

// --- portfolio ----------------------------------------------------------------------------------------

export interface PortfolioHtmlOptions extends HtmlOptions {
  /** Relative link to each repo's HTML report; null for no link. */
  link?: (row: PortfolioRow) => string | null;
}

export function renderPortfolioHtml(p: PortfolioReport, opts: PortfolioHtmlOptions): string {
  const { lang } = opts;
  const brand = resolveBrand(opts.brand);
  const m = L[lang];
  const h = H[lang];
  const sep = lang === "fr" ? " : " : ": ";
  const rows = [...p.rows].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
  const body = rows
    .map((r) => {
      const href = opts.link?.(r) ?? null;
      const name = href ? `<a href="${esc(href)}">${esc(r.name)}</a>` : esc(r.name);
      if (r.error)
        return `<tr><td>${name}</td><td colspan="8" class="muted">${h.error}${sep}${esc(r.error)}</td></tr>`;
      return `<tr><td><strong>${name}</strong></td><td class="num">${gradeBadge(r.grade, m.na)}</td><td class="num">${fmtNumber(r.score, lang)}</td>
<td style="width:28mm"><div class="bar"><span style="width:${r.score}%;background:${gradeFill(r.grade)}"></span><i class="tick" style="left:60%"></i><i class="tick" style="left:80%"></i></div></td>
<td>${esc(r.caps.join(", "))}</td><td>${r.weakestCategory ? esc(m.cats[r.weakestCategory]) : "—"}</td><td>${esc(r.tools.map((t) => h.tool[t] ?? t).join(", ")) || "—"}</td><td class="num">${r.activeAuthors90d}</td><td>${esc(r.scope)}</td></tr>`;
    })
    .join("");
  const cols = m.pCols;
  const overall = p.overall
    ? `<div class="hero"><div class="grade" style="background:${GRADE_FILL[p.overall.grade]};color:${GRADE_ON[p.overall.grade]}"><span class="letter">${p.overall.grade}</span><span class="score">${fmtNumber(p.overall.score, lang)}<small>${h.out100}</small></span>${meter(p.overall.grade)}</div><div class="verdict"><p class="label">${esc(m.portfolioOverall)}</p><p class="sentence">${esc(m.portfolioMeta(p.rows.length, p.generatedAt.slice(0, 10)))}</p><p class="small muted">${h.portfolioLinks}</p></div></div>`
    : "";
  const page = `<section class="page">
<header class="top">${brandBlock(brand, h.kind, m.portfolioTitle)}<div class="meta">${esc(p.root)}<br>${h.scanned} ${esc(p.generatedAt.slice(0, 10))}</div></header>
${overall}
<section>${rows.length ? `<table><thead><tr><th>${esc(cols[0])}</th><th class="num">${esc(cols[1])}</th><th class="num">${esc(cols[2])}</th><th></th><th>${esc(cols[3])}</th><th>${esc(cols[4])}</th><th>${esc(cols[5])}</th><th class="num">${esc(cols[6])}</th><th>${esc(cols[7])}</th></tr></thead><tbody>${body}</tbody></table>` : `<p>${h.noRepos}</p>`}</section>
<p class="small muted">${esc(m.pAuthors(p.activeAuthorsSum))} ${esc(m.fx(fmtRate(p.fx.tndPerUsd, lang), p.fx.date, p.fx.source))}</p>
${footer({ generatedAt: p.generatedAt }, brand, lang)}
</section>`;
  return doc(lang, m.portfolioTitle, brand, page);
}
