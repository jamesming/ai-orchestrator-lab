#!/usr/bin/env bash
# Rebuild every Brackwater fixture and demo asset from scratch, then verify.
#   1. generate_fixtures.py  -> seed.json and case-0X/*  (the frozen test fixtures; stdlib only)
#   2. assets/build_all.py   -> SQLite DB, rating manual, authority grant, inbox .eml + PDFs,
#                               checks, golden outputs, site cards, underwriter's desk page
# Needs uv (https://docs.astral.sh/uv/); it fetches reportlab, pypdf and pillow into a cached env on first run.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -B scripts/generate_fixtures.py .
uv run -q scripts/assets/build_all.py .
