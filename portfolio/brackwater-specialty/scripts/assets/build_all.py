# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["reportlab>=4.2", "pypdf>=5", "pillow>=10"]
# ///
"""Build every Brackwater demo asset from the frozen source of truth (seed.json + case-0X/).

Run from brackwater-specialty/:   ./scripts/build_assets.sh
One step only:                    uv run scripts/assets/build_all.py . check
"""
import os, sys
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

STEPS = ["build_db", "build_reference", "ingest_reference", "build_inbox", "check", "build_outputs", "build_sitecards", "build_desk"]

if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    only = sys.argv[2:] or STEPS
    for step in STEPS:
        if step in only:
            __import__(step).main(root)
    print("all assets built")
