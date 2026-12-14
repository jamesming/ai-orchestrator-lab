#!/usr/bin/env bash
# Rebuild every Fellwright & Quist fixture and demo asset from scratch, then verify.
#   1. generate_fixtures.py  -> seed.json, case-0X/*  (the frozen test fixtures; stdlib only)
#   2. assets/build_all.py   -> OCG PDFs, SQLite DB, pre-bill printouts, reference docs, inbox .eml, checks, golden outputs
# Needs uv (https://docs.astral.sh/uv/); it fetches reportlab and pypdf into a cached env on first run.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/generate_fixtures.py .
uv run -q scripts/assets/build_all.py .
