import type { Lang } from "./i18n.js";

const locale = (lang: Lang) => (lang === "fr" ? "fr-FR" : "en-US");

export function fmtNumber(n: number, lang: Lang, digits = 0): string {
  return new Intl.NumberFormat(locale(lang), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

/** 0.6667 → "67%" / "67 %". */
export function fmtPct(fraction: number, lang: Lang, signed = false): string {
  return new Intl.NumberFormat(locale(lang), {
    style: "percent",
    maximumFractionDigits: 0,
    signDisplay: signed ? "exceptZero" : "auto",
  }).format(fraction);
}

export function fmtSigned(n: number, lang: Lang, unit: string): string {
  const s = new Intl.NumberFormat(locale(lang), {
    maximumFractionDigits: 0,
    signDisplay: "exceptZero",
  }).format(n);
  return `${s} ${unit}`;
}

/** Small amounts get more decimals so sub-cent runs stay readable. */
function moneyDigits(n: number, min: number): number {
  return Math.max(min, n < 0.01 ? 4 : n < 1 ? 3 : 2);
}

export function fmtUsd(n: number, lang: Lang): string {
  const v = fmtNumber(n, lang, moneyDigits(n, 2));
  return lang === "fr" ? `${v} $` : `$${v}`;
}

export function fmtTnd(n: number, lang: Lang): string {
  return `${fmtNumber(n, lang, moneyDigits(n, 3))} TND`;
}

export function fmtDuration(ms: number, lang: Lang): string {
  if (ms < 1000) return `${fmtNumber(ms, lang)} ms`;
  if (ms < 120_000) return `${fmtNumber(ms / 1000, lang, 1)} s`;
  return `${fmtNumber(ms / 60_000, lang, 1)} min`;
}

/** Exchange rates: up to 4 decimals, no padding (2.93 → "2.93"). */
export function fmtRate(n: number, lang: Lang): string {
  return new Intl.NumberFormat(locale(lang), { maximumFractionDigits: 4 }).format(n);
}
