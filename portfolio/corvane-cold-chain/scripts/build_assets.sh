#!/usr/bin/env bash
# Rebuild every Corvane Cold Chain fixture and demo asset from scratch, then verify.
#   1. generate_fixtures.py  -> seed.json, case-0X/*  (the frozen test fixtures; stdlib only)
#   2. assets/build_all.py   -> SQLite ledger, telemetry readings, reference PDFs, inbox .eml, checks, golden outputs, chart.html
# Needs uv (https://docs.astral.sh/uv/); it fetches reportlab and pypdf into a cached env on first run.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/generate_fixtures.py .
uv run -q scripts/assets/build_all.py .
