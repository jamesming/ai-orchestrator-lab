# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["reportlab>=4.2", "pypdf>=5"]
# ///
"""Build every Corvane Cold Chain demo asset from the frozen source of truth (seed.json + case-0X/).

Run from corvane-cold-chain/:   ./scripts/build_assets.sh
(or: python3 scripts/generate_fixtures.py . && uv run scripts/assets/build_all.py .)
"""
import os, sys
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

STEPS = ["build_db", "build_telemetry", "build_reference", "ingest_reference", "build_inbox", "check", "build_outputs", "build_chart"]

if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    only = sys.argv[2:] or STEPS
    for step in STEPS:
        if step in only:
            __import__(step).main(root)
    print("all assets built")
