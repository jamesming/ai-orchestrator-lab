"""Scores LlamaIndex + Qdrant on the same 12 labelled questions as ../eval.mjs.

  uv run eval.py             both embedding models: gemma (cached) and nomic (Ollama)
  uv run eval.py --strict    one patient at a time, as in the real graph
"""

import sys

from rag import LABELS, MODELS, build_index, search

strict = "--strict" in sys.argv
ranks: dict[str, list[int]] = {}
for which in MODELS:
    index = build_index(which)
    ranks[which] = []
    for query, patient, want, _kind in LABELS:
        ids = [r.node.metadata["chunkId"] for r in search(index, query, patient, strict) if (r.score or 0) > 0]
        ranks[which].append(ids.index(want) + 1 if want in ids else 0)

col = lambda s: f"{s:<9}"
print("LlamaIndex + Qdrant, meaning search only.")
print("Strict: one patient at a time, as in the graph.\n" if strict else "Lab haystack: the whole practice's chart, guidelines searched separately.\n")
print(f"{'query':<58}{'kind':<13}" + "".join(col(m) for m in MODELS))
for i, (query, _patient, _want, kind) in enumerate(LABELS):
    cells = ["1st" if ranks[m][i] == 1 else f"#{ranks[m][i]}" if ranks[m][i] else "miss" for m in MODELS]
    print(f"{query:<58}{kind:<13}" + "".join(col(c) for c in cells))

n = len(LABELS)
print("\n" + " " * 71 + "—" * 18)
for label, f in [("hit@1", lambda r: r == 1), ("hit@3", lambda r: 0 < r <= 3), ("MRR", lambda r: 1 / r if r else 0)]:
    print(f"{label:<71}" + "".join(col(f"{sum(map(f, ranks[m])) / n:.2f}") for m in MODELS))

print("\nHit@1 by kind of query:")
kinds = list(dict.fromkeys(row[3] for row in LABELS))
for kind in kinds:
    idx = [i for i, row in enumerate(LABELS) if row[3] == kind]
    print(f"  {kind:<13}" + "".join(f"{m} {sum(ranks[m][i] == 1 for i in idx)}/{len(idx)}".ljust(16) for m in MODELS))
