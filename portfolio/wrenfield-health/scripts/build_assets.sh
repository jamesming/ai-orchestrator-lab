#!/usr/bin/env bash
# Rebuild Wrenfield's demo documents and chart.html, then check them against the test data.
# Needs uv. Patient photos are separate (scripts/assets/portraits.py, needs the image server).
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
uv run -q scripts/assets/build_assets.py
uv run -q scripts/assets/check.py
uv run -q scripts/assets/build_chart.py
