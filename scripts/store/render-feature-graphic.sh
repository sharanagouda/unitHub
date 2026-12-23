#!/bin/sh
# Renders the Play Store feature graphic (1024×500 PNG) from feature-graphic.html.
# Usage (from repo root): sh scripts/store/render-feature-graphic.sh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
OUT="$DIR/../../docs/store/feature-graphic-1024x500.png"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars \
  --force-device-scale-factor=1 --window-size=1024,500 --screenshot="$OUT" "file://$DIR/feature-graphic.html" >/dev/null 2>&1
sips -g pixelWidth -g pixelHeight "$OUT"
