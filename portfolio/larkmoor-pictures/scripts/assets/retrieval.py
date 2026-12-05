"""Deterministic lexical retriever (BM25) over fixtures/index/chunks_full.jsonl. Standard library only.

This is the stand-in for rights.search_contracts in tests and demos. Production would be hybrid
(BM25 + embeddings, reranked), but the two rules that matter are the same and are applied BEFORE ranking:
  1. status == EXECUTED   (server-side; the caller cannot turn it off)
  2. titleId filter
"""
import json, math, re
from collections import Counter

TOKEN = re.compile(r"[a-z0-9]+")
TERR_WORDS = {"US": "United States", "UK": "United Kingdom", "DE": "Germany", "FR": "France",
              "NORDICS": "Nordic Denmark Finland Iceland Norway Sweden"}


def tok(s):
    return TOKEN.findall(s.lower())


def load_index(path):
    return [json.loads(l) for l in open(path)]


def standard_query(title_name, territory):
    """The query retrieve_rights sends for each title. Kept fixed so retrieval is reproducible."""
    return f"\"{title_name}\" rights grant owner {TERR_WORDS.get(territory, territory)} SVOD territory excluding music license holdback exclusive"


class BM25:
    def __init__(self, docs, k1=1.4, b=0.75):
        self.docs = docs; self.k1 = k1; self.b = b
        self.toks = [tok(d["text"]) for d in docs]
        self.avg = sum(map(len, self.toks)) / max(1, len(self.toks))
        df = Counter(t for ts in self.toks for t in set(ts))
        n = len(docs)
        self.idf = {t: math.log(1 + (n - c + 0.5) / (c + 0.5)) for t, c in df.items()}

    def score(self, q, i):
        tf = Counter(self.toks[i]); L = len(self.toks[i]); s = 0.0
        for t in sorted(set(tok(q))):   # fixed order -> identical float sums in Python and the browser port
            if t in tf:
                s += self.idf[t] * tf[t] * (self.k1 + 1) / (tf[t] + self.k1 * (1 - self.b + self.b * L / self.avg))
        return s


def search(index, query, title_id=None, k=6, executed_only=True):
    """Filter first, then rank. Returns [(score, chunk)]."""
    pool = [c for c in index if (not executed_only or c["status"] == "EXECUTED") and (title_id is None or title_id in c["titleIds"])]
    if not pool:
        return []
    bm = BM25(pool)
    ranked = sorted(((bm.score(query, i), c) for i, c in enumerate(pool)), key=lambda x: (-x[0], x[1]["chunkId"]))
    return ranked[:k]
