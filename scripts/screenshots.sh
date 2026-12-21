#!/usr/bin/env bash
# Regenerates docs/assets/*.png and docs/sample/ from a scan of a public repo.
# Usage: scripts/screenshots.sh <path-to-public-repo>
set -euo pipefail
REPO="${1:?usage: scripts/screenshots.sh <path-to-public-repo>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cd "$ROOT"
pnpm -s build
node dist/cli/index.js "$REPO" --out "$TMP/scans" --format html --lang en >/dev/null 2>&1
SCAN="$(ls -d "$TMP"/scans/*/)"

npx tsx scripts/terminal-html.ts "$SCAN/scan.json" ".hx/scans/$(basename "$SCAN")" > "$TMP/terminal.html"
shot() { "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size="$2" --screenshot="$3" "file://$1" >/dev/null 2>&1; }
shot "$TMP/terminal.html" 760,560 docs/assets/terminal.png
shot "$SCAN/scorecard.en.html" 1100,905 docs/assets/scorecard.png

rm -rf docs/sample && mkdir -p docs/sample
cp "$SCAN"/scorecard.en.md "$SCAN"/scorecard.en.html "$SCAN"/scan.json docs/sample/
ls -la docs/assets docs/sample
