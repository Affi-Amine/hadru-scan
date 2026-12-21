import type { Grade } from "../core/index.js";

/**
 * Hadru brand tokens for the HTML/PDF reports. Hadru brand palette.
 * (v1.0, 2026-10-31); values are copied here so the reports stay self-contained.
 */
export const HADRU = {
  purple: "#9B2C7A",
  purple100: "#F7E5F0",
  purple300: "#E59DCA",
  ink: "#1A151E",
  ink950: "#100B13",
  ink800: "#2C2631",
  ink700: "#463F4B",
  ink400: "#A19CA5",
  ink300: "#CCC9CF",
  ink200: "#E2E0E4",
  ink100: "#F1EFF2",
  slate: "#5E5863",
  paper: "#F5F5F4",
  white: "#FFFFFF",
} as const;

/** Brand book §4: headings, body, numbers/code. The system fonts after them keep offline pages readable. */
export const FONT_HEAD = '"Schibsted Grotesk","Helvetica Neue",Arial,sans-serif';
export const FONT_BODY = '"Atkinson Hyperlegible Next","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
export const FONT_MONO = '"IBM Plex Mono",ui-monospace,"SF Mono",Menlo,Consolas,monospace';
export const FONT_SYSTEM =
  '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
export const FONT_SYSTEM_MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

/** The only remote resource of a Hadru-branded page; without network the font stacks above fall back. */
export const FONTS_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:ital,wght@0,400;0,600;1,400&amp;family=IBM+Plex+Mono:wght@400;500;600&amp;family=Schibsted+Grotesk:wght@500;600;700&amp;display=swap" rel="stylesheet">';

/**
 * Grade chips (brand book §5): one lightness ramp, pale A to dark F, so a grayscale print still sorts
 * correctly. Always shown with the letter (and the meter where there is room), never colour alone.
 * The scan has no E grade; D and F keep the book's D and F.
 */
export const GRADE_FILL: Record<Grade, string> = {
  A: "#98DEDD",
  B: "#67A6E6",
  C: "#9B8F79",
  D: "#A76900",
  F: "#6A1C25",
};
export const GRADE_ON: Record<Grade, string> = {
  A: HADRU.ink,
  B: HADRU.ink,
  C: HADRU.ink,
  D: HADRU.white,
  F: HADRU.white,
};
/** Five-segment meter: A fills five, F none (E, which the scan does not use, would fill one). */
export const GRADE_METER: Record<Grade, number> = { A: 5, B: 4, C: 3, D: 2, F: 0 };

export function meter(g: Grade): string {
  const n = GRADE_METER[g];
  return `<span class="meter" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => (i < n ? '<i class="on"></i>' : "<i></i>")).join("")}</span>`;
}

/**
 * The Hadru wordmark, inline SVG. Ink strokes use `--wm-ink`
 * and the tick `--wm-tick` (fallback: the light-background file's colours), so a dark theme can swap
 * them like the reversed file does.
 */
export function wordmark(cls = "wordmark"): string {
  return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 308 116" role="img" aria-label="Hadru"><title>Hadru</title><path d="M5 0V84M5 56A23 23 0 0 1 51 56V84M95 33A23 23 0 1 0 95 79A23 23 0 1 0 95 33ZM118 28V84M163 33A23 23 0 1 0 163 79A23 23 0 1 0 163 33ZM186 0V84M211 28V84M211 56A23 23 0 0 1 234 33H243M257 28V56A23 23 0 0 0 303 56M303 28V84" fill="none" stroke="${HADRU.ink}" style="stroke:var(--wm-ink,${HADRU.ink})" stroke-width="10"/><path d="M0 98H308M1.25 98V108M31.68 98V104M62.1 98V104M92.53 98V104M122.95 98V104M153.38 98V108M183.8 98V104M214.22 98V104M244.65 98V104M275.07 98V104" fill="none" stroke="${HADRU.ink}" style="stroke:var(--wm-ink,${HADRU.ink})" stroke-width="2.5"/><path d="M305.5 96.75V116" fill="none" stroke="${HADRU.purple}" style="stroke:var(--wm-tick,${HADRU.purple})" stroke-width="5"/></svg>`;
}
