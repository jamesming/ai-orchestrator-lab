"""Filler entities so the ledger looks like a business with ~61,000 shipments a year, not five rows. Seeded and deterministic.

The five case shipments, the SKUs, the carrier contract, the customers and the five case loggers all come from the frozen
fixtures. Everything here is extra, and none of it touches a case: no filler shipment shares a SKU lot, logger or carrier
domain with a case, and none can change a case decision (check.py proves the case outcomes without them).
"""
import random
from datetime import datetime, timedelta, timezone

FILLER_SKUS = {   # a business has more products than the two in the cases (illustrative budgets, same convention)
    "BX-310": {"name": "Biologic prefilled syringe kit (2-8 C)", "unitValue": 960.0, "budgetHours": 72.0},
    "CT-14": {"name": "Clinical trial cold pack kit (2-8 C)", "unitValue": 410.0, "budgetHours": 36.0},
    "VX-55": {"name": "Vaccine multi-dose carton (2-8 C)", "unitValue": 275.0, "budgetHours": 24.0},
}

FILLER_CARRIERS = [
    {"id": "CA-2", "name": "Ridgeline Reefer Lines", "domains": ["ridgelinereefer.example"], "slaMin": 360, "slaAmount": 200.0, "cap": 35000.0, "contract": "CC-RR-2024"},
    {"id": "CA-3", "name": "Sierra Cold Haul", "domains": ["sierracoldhaul.example"], "slaMin": 240, "slaAmount": 300.0, "cap": 40000.0, "contract": "CC-SC-2025"},
]

FILLER_CUSTOMERS = ["Alder Creek Oncology", "Bridgewater Pediatrics", "Cinder Point Research", "Dunmore Infusion Group", "Eastfold Clinical Trials",
                    "Fennimore Health Network", "Garnet Valley Hospital", "Hollin Court Dialysis", "Ibsen Park Research", "Juniper Ford Clinics"]

# One filler logger has an EXPIRED calibration certificate (a near miss for CALIBRATION_INVALID). No case shipment uses it.
FILLER_LOGGERS = [(f"LG-{5000 + i}", "2027-01-31" if i != 3 else "2026-06-30") for i in range(1, 25)]

DCS = ["Reno DC", "Sacramento DC", "Boise DC", "Salt Lake DC"]


def filler_shipments(n=24, seed=2026):
    rng = random.Random(seed)
    out = []
    skus = list(FILLER_SKUS) + ["BX-220", "CT-9"]
    for i in range(n):
        sku = rng.choice(skus)
        start = datetime(2026, 11, 20, tzinfo=timezone.utc) + timedelta(hours=rng.randrange(0, 400))
        carrier = rng.choice(FILLER_CARRIERS)
        out.append({"shipmentId": f"SH-8{i + 1:04d}", "sku": sku, "units": rng.choice([20, 30, 40, 60, 80, 120]), "lot": f"LOT-{sku}-25{i % 90 + 10:02d}",
                    "customerIdx": rng.randrange(len(FILLER_CUSTOMERS)), "logger": FILLER_LOGGERS[i][0], "carrier": carrier["id"],
                    "dc": rng.choice(DCS), "start": start, "readings": 96, "excursion": i % 4 == 1, "exAt": rng.randrange(20, 70)})
    return out
