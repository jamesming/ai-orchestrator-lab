#!/usr/bin/env bash
# Rebuild Rookhollow's test data, test evidence, graph run records, step-by-step page and PDFs. Needs local Postgres, npm install, and uv.
# The pictures are separate (they need the image server): see ASSETS.md.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -B scripts/generate_fixtures.py .
(cd ../.. && npm run -s rook:evidence)
(cd ../.. && npm run -s rook:eval)
(cd ../walkthrough && node build-panel.mjs)
(cd ../walkthrough && npm run -s capture:rook && node build-page.mjs rookhollow)
python3 -B scripts/build_lesson.py
uv run -q scripts/assets/build_pdfs.py .
