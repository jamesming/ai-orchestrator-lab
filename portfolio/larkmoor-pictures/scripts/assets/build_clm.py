"""Render every CLM document to PDF and write the admin-reviewed clause metadata sidecar.

Outputs (fixtures/clm/):
  pdf/<docId>.pdf          executed contracts AND drafts, as a real CLM repository holds both
  clm_registry.json        one row per document: type, status, counterparty, titles, file hash, pages
  clm_metadata.json        per-clause metadata keyed by chunkId. In production a contracts admin reviews this
                           at CLM ingest; the agent never writes it. ingest.py joins it to the extracted text.
"""
import os
from common import *
from library import build_library, filler_catalog, filler_docs


def is_sub(par):
    return par[:3] in {f"({c})" for c in "abcdefgh"}


def render(d, path):
    story = []
    executed = d["status"] == "EXECUTED"
    story.append(Paragraph(esc(d["docTitle"].upper()), S["title"]))
    pics = d.get("_pictureLine")
    if pics:
        story.append(Paragraph(esc(pics), S["subtitle"]))
    story.append(Paragraph(esc(f"Document ID: {d['docId']}   |   Status: {d['status']}   |   Dated: {d['dated']}"), S["meta"]))
    story.append(Spacer(1, 14))
    parties = "; and ".join(f"{name}{', ' + desc if desc else ''} (\"{role}\")" for role, name, desc in d["parties"])
    lead = "THIS CERTIFICATE is given as of" if d["docType"] == "CHAIN_OF_TITLE" else "THIS AGREEMENT is made as of"
    story.append(Paragraph(esc(f"{lead} {d['dated']} by {parties}."), S["body"]))
    if d.get("notes"):
        story.append(Paragraph(esc(f"CLM note: {d['notes']}"), S["small"])); story.append(Spacer(1, 6))
    for n, cl in enumerate(d["clauses"], 1):
        story.append(Paragraph(esc(f"{n}. {cl['heading']}"), S["h"]))
        for par in cl["body"]:
            story.append(Paragraph(esc(par), S["sub"] if is_sub(par) else S["body"]))
    story.append(Spacer(1, 10))
    story.append(Paragraph("IN WITNESS WHEREOF, the parties have executed this instrument as of the date first written above.", S["body"]))
    story.append(Spacer(1, 8))
    if executed and d["signers"]:
        rows = [[Paragraph(esc(f"For {party}:"), S["sig"]), ""] for party, _, _ in d["signers"]]
        cells = []
        for party, name, title in d["signers"]:
            cells.append(Paragraph(esc(f"For {party}") + "<br/>" + f"<i>/s/ {esc(name)}</i><br/>" + esc(f"{name}, {title}") + "<br/>" +
                                   esc(f"Date: {d['dated']}"), S["sig"]))
        while len(cells) % 2: cells.append("")
        story.append(table([cells[i:i + 2] for i in range(0, len(cells), 2)], [3.3 * inch, 3.3 * inch], header=False))
    else:
        story.append(Paragraph("For Publisher: ______________________   Date: ________", S["sig"]))
        story.append(Paragraph("For Larkmoor Pictures: ______________________   Date: ________", S["sig"]))
        story.append(Paragraph("[NOT EXECUTED. Circulated for negotiation only.]", S["sig"]))
    for s in d["schedules"]:
        story.append(PageBreak())
        story.append(Paragraph(esc(f"SCHEDULE {s['letter']} - {s['heading']}"), S["h"]))
        for par in s["body"]:
            story.append(Paragraph(esc(par), S["body"]))
    build_pdf(path, story, d["docId"], watermark=d["watermark"], title=f"{d['docId']} {d['docTitle']}")


def main(root):
    init(root)
    seed, gold = load_seed(), load_gold_chunks()
    G = {c["chunkId"]: c for c in gold}
    filler = filler_catalog(seed)
    docs = build_library(seed, gold) + filler_docs(filler)
    names = {**{k: v["name"] for k, v in seed["titles"].items()}, **{f["titleId"]: f["name"] for f in filler}}
    years = {**{k: v["year"] for k, v in seed["titles"].items()}, **{f["titleId"]: f["year"] for f in filler}}
    out = ensure_dir(p("fixtures", "clm", "pdf"))
    for f in os.listdir(out):
        os.remove(os.path.join(out, f))
    registry, meta, seen_gold = [], {}, set()
    for d in docs:
        assert d["docId"] not in {r["docId"] for r in registry}, d["docId"]
        if d["titleIds"]:
            d["_pictureLine"] = "Re: " + ", ".join(f"\"{names[t]}\" ({years[t]})" for t in d["titleIds"])
        for n, cl in enumerate(d["clauses"], 1):
            cid = f"{d['chunkPrefix']}#c{n}"
            m = {"docId": d["docId"], "docType": d["docType"], "status": d["status"], "titleIds": d["titleIds"],
                 "clauseNo": n, "heading": cl["heading"], "clauseType": cl["clauseType"]}
            if cl.get("gold"):
                g = G[cid]   # KeyError here means a gold clause landed at the wrong clause number
                assert normalize(" ".join(cl["body"])) == g["text"], cid
                m.update({k: v for k, v in g.items() if k not in ("chunkId", "text", "sha256")})
                m["gold"] = True; seen_gold.add(cid)
            m.update(cl.get("meta", {}))
            meta[cid] = m
        for s in d["schedules"]:
            meta[f"{d['chunkPrefix']}#s{s['letter']}"] = {"docId": d["docId"], "docType": d["docType"], "status": d["status"],
                                                         "titleIds": d["titleIds"], "heading": f"SCHEDULE {s['letter']} - {s['heading']}",
                                                         "clauseType": "SCHEDULE"}
        path = os.path.join(out, f"{d['docId']}.pdf")
        render(d, path)
        registry.append({"docId": d["docId"], "chunkPrefix": d["chunkPrefix"], "docType": d["docType"], "status": d["status"],
                         "docTitle": d["docTitle"], "titleIds": d["titleIds"], "counterparty": d["counterparty"],
                         "dated": d["dated"], "executed": d["status"] == "EXECUTED", "pdf": f"fixtures/clm/pdf/{d['docId']}.pdf",
                         "fileSha256": sha256_file(path)})
    missing = set(G) - seen_gold
    assert not missing, f"gold chunks with no PDF clause: {missing}"
    wj(p("fixtures", "clm", "clm_registry.json"), registry)
    wj(p("fixtures", "clm", "clm_metadata.json"), meta)
    wj(p("fixtures", "clm", "filler_catalog.json"), filler)
    print(f"clm: {len(registry)} documents ({sum(1 for r in registry if not r['executed'])} draft), {len(meta)} clause metadata rows, "
          f"{len(seen_gold)}/17 gold clauses placed")
    return registry, filler


if __name__ == "__main__":
    import sys; main(sys.argv[1])
