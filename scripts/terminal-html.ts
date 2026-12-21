/**
 * Renders the terminal summary of a scan.json as a standalone HTML page (ANSI colours → spans),
 * for the README screenshot. Usage: tsx scripts/terminal-html.ts <scan.json> <reportDir> > out.html
 */
import { readFileSync } from "node:fs";
import { renderTerminal } from "../src/cli/terminal.js";

const [file, reportDir] = process.argv.slice(2);
if (!file) throw new Error("usage: terminal-html.ts <scan.json> [reportDir]");
const report = JSON.parse(readFileSync(file, "utf8"));
const text = renderTerminal(report, { lang: "en", color: true, reportDir });

const ESC = String.fromCharCode(27);
const COLORS: Record<string, string> = {
  "1": "font-weight:700",
  "2": "color:#7d8590",
  "31": "color:#ff7b72",
  "32": "color:#3fb950",
  "33": "color:#d29922",
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
let open = 0;
const body = esc(text).replace(new RegExp(`${ESC}\\[(\\d+)m`, "g"), (_m, code: string) => {
  if (code === "0") {
    const close = "</span>".repeat(open);
    open = 0;
    return close;
  }
  open++;
  return `<span style="${COLORS[code] ?? ""}">`;
});

process.stdout.write(`<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#0d1117}
.win{margin:24px;border-radius:10px;background:#161b22;box-shadow:0 8px 30px #0008;overflow:hidden;width:max-content}
.bar{height:28px;background:#21262d;display:flex;gap:8px;align-items:center;padding:0 12px}
.bar i{width:12px;height:12px;border-radius:50%;display:block}
pre{margin:0;padding:18px 22px 20px;color:#e6edf3;font:15px/1.45 "SF Mono",Menlo,Consolas,monospace}
.p{color:#7d8590}
</style><div class="win"><div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div><pre><span class="p">$</span> npx hadru-scan .\n\n${body}</pre></div>`);
