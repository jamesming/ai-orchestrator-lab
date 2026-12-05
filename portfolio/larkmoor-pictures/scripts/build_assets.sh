#!/usr/bin/env bash
# Rebuild every Larkmoor fixture and demo asset from scratch, then verify.
#   1. generate_fixtures.py  -> seed.json, corpus/chunks.jsonl, case-0X/*  (the frozen test fixtures; stdlib only)
#   2. assets/build_all.py   -> contract PDFs, index, SQLite DB, reference docs, inbox .eml, checks, golden outputs, posters
# Needs uv (https://docs.astral.sh/uv/); it fetches reportlab, pypdf and pillow into a cached env on first run.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/generate_fixtures.py .
uv run -q scripts/assets/build_all.py .
