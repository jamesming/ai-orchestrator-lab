"""Try the contract retriever yourself. Standard library only, so plain python3 works.

  python3 scripts/assets/search.py "Rookery Waltz Germany" --title T-112
  python3 scripts/assets/search.py "Lantern Song France amendment" --title T-104 --no-filter   # see the DRAFT sneak in
  python3 scripts/assets/search.py --case case-03-hitl-escalation                              # what retrieve_rights sees per title
"""
import argparse, json, os, sys
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from retrieval import load_index, search, standard_query

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def show(hits, must=()):
    for rank, (score, c) in enumerate(hits, 1):
        mark = "*" if c["chunkId"] in must else " "
        status = "" if c["status"] == "EXECUTED" else f"  <<{c['status']}>>"
        print(f" {mark}{rank}. {score:6.2f}  {c['chunkId']:<24} {c['docType']:<20} p.{c['page']}  {c['heading']}{status}")
        print(f"      {c['text'][:150]}{'...' if len(c['text']) > 150 else ''}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("query", nargs="?"); ap.add_argument("--title"); ap.add_argument("-k", type=int, default=6)
    ap.add_argument("--no-filter", action="store_true", help="drop the server-side status=EXECUTED filter (never allowed in production)")
    ap.add_argument("--case")
    a = ap.parse_args()
    index = load_index(os.path.join(ROOT, "fixtures", "index", "chunks_full.jsonl"))
    if a.case:
        c = json.load(open(os.path.join(ROOT, "fixtures", a.case, "case.json")))
        terr = c["expected"]["analysis"]["territory"]
        for l in c["expected"]["lines"]:
            q = standard_query(l["title"], terr); must = c["expected"]["retrieval"]["mustRetrieve"][l["titleId"]]
            print(f"\n== {l['titleId']} {l['title']} -> {l['status']}   (* = mustRetrieve)\n   query: {q}")
            show(search(index, q, title_id=l["titleId"], k=a.k), must)
        return
    if not a.query:
        ap.error("give a query or --case")
    show(search(index, a.query, title_id=a.title, k=a.k, executed_only=not a.no_filter))


if __name__ == "__main__":
    main()
