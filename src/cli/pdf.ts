import { execFile } from "node:child_process";
import { access, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function playwrightChromes(): Promise<string[]> {
  // Browsers Playwright already downloaded; we never download one ourselves.
  const cache = join(homedir(), "Library", "Caches", "ms-playwright");
  const dirs = (await readdir(cache).catch(() => [] as string[]))
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort()
    .reverse();
  const out: string[] = [];
  for (const d of dirs)
    for (const sub of [
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
      "chrome-linux/chrome",
      "chrome-linux64/chrome",
    ])
      out.push(join(cache, d, sub));
  return out;
}

/**
 * A Chrome or Chromium already on this machine: `HX_CHROME`, the standard macOS app paths, a browser
 * Playwright has already downloaded, or common Linux paths. Returns null when none is found.
 */
export async function findChrome(env = process.env): Promise<string | null> {
  const candidates = [
    env.HX_CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    join(homedir(), "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    join(homedir(), "Applications/Chromium.app/Contents/MacOS/Chromium"),
    ...(await playwrightChromes()),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((p): p is string => !!p);
  for (const p of candidates) if (await exists(p)) return p;
  return null;
}

/** How to get a PDF without a local browser. */
export const PDF_HELP = {
  fr: "Pas de Chrome/Chromium local : ouvrez le fichier HTML dans un navigateur, Fichier → Imprimer → Enregistrer au format PDF (A4, marges par défaut, « Graphiques d'arrière-plan » cochés). Ou définissez HX_CHROME=/chemin/vers/chrome.",
  en: "No local Chrome/Chromium: open the HTML file in a browser, File → Print → Save as PDF (A4, default margins, “Background graphics” on). Or set HX_CHROME=/path/to/chrome.",
};

/**
 * Prints `htmlPath` to `pdfPath` with headless Chrome: a throwaway profile, no header/footer added by the
 * browser. No network needed: a Hadru-branded page fetches its Google Fonts when online and prints with
 * the system fallback fonts otherwise (the layout fits A4 with both).
 */
export async function htmlToPdf(
  chrome: string,
  htmlPath: string,
  pdfPath: string,
): Promise<{ bytes: number }> {
  const profile = await mkdtemp(join(tmpdir(), "hx-chrome-"));
  try {
    await run(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        `--user-data-dir=${profile}`,
        "--no-pdf-header-footer",
        `--print-to-pdf=${pdfPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { timeout: 60_000 },
    );
    return { bytes: (await stat(pdfPath)).size };
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}
