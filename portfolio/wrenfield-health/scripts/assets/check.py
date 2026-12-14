# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["reportlab>=4.2", "pypdf>=5", "pillow>=10"]
# ///
"""Prove the documents agree with the frozen test data. Fails loudly if anyone edits one side only."""
import csv, glob, hashlib, json, os, re, sys
from email import policy
from email.parser import BytesParser
from pypdf import PdfReader
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_assets import CHUNKS, FILLER_LABS, PATIENTS, fx

norm = lambda s: re.sub(r"\s+", " ", s).strip()
text_of = lambda path: norm(" ".join(page.extract_text() or "" for page in PdfReader(path).pages))

def main():
    # 1. Every retrievable passage appears word for word in the document it stands for.
    for c in CHUNKS:
        assert hashlib.sha256(c["text"].encode()).hexdigest() == c["sha256"], c["chunkId"]
        if c["docType"] == "guideline":
            path = fx("reference", "guidelines", c["chunkId"].split(":")[1] + ".pdf")
            assert norm(c["text"]) in text_of(path), c["chunkId"]
        elif c["docType"] == "progress_note":
            key = c["chunkId"].split(":")[2].split("#")[0]
            path = glob.glob(fx("ehr", c["tenantId"], c["patientId"], "notes", f"*-{key}.pdf"))[0]
            assert norm(c["text"]) in text_of(path), c["chunkId"]
        elif c["docType"] == "outside_echo":
            side = json.load(open(glob.glob(fx("fax", c["tenantId"], c["patientId"], "*echo*.ocr.json"))[0]))
            assert side["text"] == c["text"] and side["sha256"] == c["sha256"]
        elif c["docType"] == "outside_letter":
            eml = glob.glob(fx("inbox", c["tenantId"], "*.eml"))[0]
            body = BytesParser(policy=policy.default).parse(open(eml, "rb")).get_body(("html",)).get_content()
            letter = c["text"].split("\n\n", 1)[1]
            assert norm(letter) in norm(body), "letter body differs from the fixture"
        else:
            raise AssertionError(f"no document stands for {c['chunkId']}")
    # 2. Faxes are pictures: no text layer to cheat with.
    scans = glob.glob(fx("fax", "*", "*", "*.pdf"))
    assert len(scans) == 2 and all(text_of(s) == "" for s in scans)
    # 3. FHIR bundles hold exactly the seed facts, plus filler on codes the rules never read.
    filler = {f[0] for f in FILLER_LABS}
    assert not filler & {"98979-8", "4548-4", "9318-7", "10230-1", "44261-6"}
    for pid, p in PATIENTS.items():
        res = [e["resource"] for e in json.load(open(fx("ehr", p["tenantId"], pid, "fhir-bundle.json")))["entry"]]
        obs = {(r["id"], r["code"]["coding"][0]["code"], r["valueQuantity"]["value"], r["effectiveDateTime"])
               for r in res if r["resourceType"] == "Observation" and r["code"]["coding"][0]["code"] not in filler}
        assert obs == {(l["id"], l["loinc"], l["value"], l["date"]) for l in p["labs"]}, pid
        assert [r["code"]["coding"][0]["code"] for r in res if r["resourceType"] == "Condition"] == [c["code"] for c in p["problems"]], pid
    # 4. Claims add no diagnosis beyond the problem list and the seed claims.
    for path in glob.glob(fx("external", "*", "payer-claims.csv")):
        for row in csv.DictReader(open(path)):
            p = PATIENTS[row["patient_id"]]
            assert row["icd10"] in {c["code"] for c in p["problems"]} | {c["code"] for c in p["claims"]}, row
    # 5. Tenant boundary on disk: the other practice's patient lives only in the other practice's folders.
    for path in glob.glob(fx("*", "t-jvfm", "**", "*"), recursive=True):
        assert "pt-2004" not in path
        if path.endswith((".csv", ".json", ".txt", ".hl7", ".eml")):
            assert "pt-2004" not in open(path, encoding="utf-8").read(), path
    print(f"CHECK OK: {len(CHUNKS)} passages match their documents; charts match seed.json; tenants separate")

if __name__ == "__main__":
    main()
