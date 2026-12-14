"""fixtures/telemetry/readings/<logger>.csv: what the logger platform holds (telemetry.get_readings serves these).

The five case files are copied VERBATIM from the frozen case folders (case 4's directive comment line included: the parser drops
it and reports LOGGER_FILE_DIRECTIVE). Filler shipments get seeded readings. fixtures/telemetry/calibration/<logger>.json is the
calibration record (the ONLY source of an offset), from the ledger.
"""
import os, random, shutil, sqlite3
from datetime import timedelta
from common import *
import library as L


def main(root):
    init(root)
    out = ensure_dir(p("fixtures", "telemetry", "readings"))
    for cid in CASES:
        c = load_case(cid)
        shutil.copyfile(p("fixtures", cid, "logger.csv"), os.path.join(out, f"{c['input']['shipmentId']}-logger.csv"))
    rng = random.Random(7)
    for s in L.filler_shipments():
        lines = ["timestamp_utc,temp_c,logger_id"]
        for i in range(s["readings"]):
            t = s["start"] + timedelta(minutes=15 * i)
            v = round([4.2, 4.6, 5.0, 4.8, 4.4, 4.1, 4.5, 4.9][i % 8] + rng.uniform(-0.3, 0.3), 1)
            if s["excursion"] and s["exAt"] <= i < s["exAt"] + 3:
                v = round(8.6 + rng.uniform(0, 0.8), 1)
            lines.append(f"{t.strftime('%Y-%m-%dT%H:%M:%SZ')},{v:.1f},{s['logger']}")
        wt(os.path.join(out, f"{s['shipmentId']}-logger.csv"), "\n".join(lines) + "\n")
    db = sqlite3.connect(p("fixtures", "db", "corvane.sqlite"))
    cal = ensure_dir(p("fixtures", "telemetry", "calibration"))
    for lid, cert, through, off in db.execute("SELECT logger_id, cert_id, cert_valid_through, offset_c FROM loggers ORDER BY logger_id"):
        wj(os.path.join(cal, f"{lid}.json"), {"loggerId": lid, "certId": cert, "certValidThrough": through, "offsetC": off, "source": "calibration lab certificate"})
    print(f"telemetry: {len(CASES)} case logger files copied verbatim + {len(L.filler_shipments())} filler files, calibration records for {db.execute('SELECT COUNT(*) FROM loggers').fetchone()[0]} loggers")
