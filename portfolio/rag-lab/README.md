# rag-lab: run RAG (Retrieval-Augmented Generation) yourself

Four small scripts on **Wrenfield's real chunks** ([fixtures/corpus/chunks.jsonl](../wrenfield-health/fixtures/corpus/chunks.jsonl), 15 passages: patient notes and clinical guidelines). They measure what the lessons don't: Wrenfield's graph searches by keyword, BM25 (Best Matching 25), until its step 12b moves it to Qdrant, and Larkmoor's uses BM25 throughout. (LangChain lesson 5 builds an embedding retriever by hand, outside a graph.) Here you add embeddings to the same filtered search, merge the two, measure them, and wrap them in a LangGraph loop.

Read [../LEARN-RAG.md](../LEARN-RAG.md) first for the ideas. Everything is a toy corpus on purpose: the method matters, the exact numbers don't.

## What you need

- Node 20 or newer. No new packages: `@langchain/langgraph` is already installed at the repo root.
- A local embeddings server for the meaning search. The scripts call an OpenAI-style `/v1/embeddings` endpoint, by default `http://127.0.0.1:11235` with `mlx-community/embeddinggemma-2-8bit` (mlx-serve). Change it with `EMBED_URL` and `EMBED_MODEL`. Vectors are cached in `.embeddings-cache.json`, so a second run needs no server.
- Optional, for `corrective.mjs` only: a local chat model at `CHAT_URL` (default `http://127.0.0.1:11235/v1/chat/completions`, `CHAT_MODEL`). Without one it falls back to plain code for the rewrite and the answer.

## The scripts

| Script | What it shows | Run |
|---|---|---|
| [lib.mjs](lib.mjs) | The shared parts: the filter-first rule, BM25 (copied from the lesson), embeddings with cosine similarity, and RRF (Reciprocal Rank Fusion) to merge two rankings | imported |
| [compare.mjs](compare.mjs) | Keyword, meaning and hybrid search side by side on five hand-picked questions | `node compare.mjs` |
| [eval.mjs](eval.mjs) | Scores all three on 12 labelled questions: hit@1, hit@3 and MRR (Mean Reciprocal Rank) | `node eval.mjs` |
| [corrective.mjs](corrective.mjs) | A corrective-RAG **LangGraph**: retrieve, grade, rewrite and retry (capped), answer, check citations, or abstain | `node corrective.mjs` |
| [eval-ocg.mjs](eval-ocg.mjs) | Keyword, meaning and hybrid search on Fellwright's real guideline clauses: 18 questions × 2 clients, including the node's six fixed questions. Needs the local embedding server for new queries (cached in `.ocg-queries-cache.json`) | `node eval-ocg.mjs` |

| [llamaindex/](llamaindex/) | The same eval again with a framework and a real vector database: LlamaIndex + Qdrant + Ollama. [See below](#the-same-thing-with-llamaindex--qdrant--ollama) | `cd llamaindex && uv run eval.py` |

The 12 questions that `eval.mjs` and `llamaindex/eval.py` are scored on live in [labels.json](labels.json). Add one there and both evals pick it up.

Add `--strict` to `compare.mjs` or `eval.mjs` to search one patient at a time, as the real graph does. The default is a wider haystack (the whole practice's chart) so ranking has something to rank. The real graph never widens the filter.

## What the runs showed

Saved output: [RESULTS-ocg.txt](RESULTS-ocg.txt) (Fellwright: meaning hit@3 1.00, keyword 0.78, plain hybrid 0.83; on 8 paraphrases meaning got 16/16 and keyword 8/16), [RESULTS-eval.txt](RESULTS-eval.txt), [RESULTS-compare.txt](RESULTS-compare.txt), [RESULTS-compare-strict.txt](RESULTS-compare-strict.txt), [RESULTS-corrective.txt](RESULTS-corrective.txt), [RESULTS-corrective-abstain.txt](RESULTS-corrective-abstain.txt).

**Eval (12 questions, embeddinggemma-2-8bit):**

| | keyword | meaning | hybrid |
|---|---|---|---|
| hit@1 (right chunk first) | 0.67 | 0.83 | 0.83 |
| hit@3 (right chunk in the top 3) | 0.67 | 0.92 | 0.83 |
| MRR | 0.67 | 0.90 | 0.87 |

| Kind of question | keyword | meaning | hybrid |
|---|---|---|---|
| Paraphrase (5), such as "heart pumping weakly" for "ejection fraction 30 percent" | 1 / 5 | 3 / 5 | 3 / 5 |
| Exact words (2) | 2 / 2 | 2 / 2 | 2 / 2 |
| A question about a guideline (3) | 3 / 3 | 3 / 3 | 3 / 3 |
| An exact code (2), such as `I12.9` | 2 / 2 | 2 / 2 | 2 / 2 |

What to take from it, and what not to:

1. **Keyword search fails silently on paraphrase.** "Worsening renal impairment" shares no word with "Kidney function lower". BM25 scored every chunk 0 and returned the first ones in ID order. `eval.mjs` counts a zero score as a miss, and `rrf` ignores a list that matched nothing (on principle: see the last two rows of the table below).
2. **Meaning search is much better on paraphrase, not perfect.** It put the right chunk 4th for "worsening renal impairment". A small embedding model is weak on clinical synonyms. Fixes: a reranker, a better model, or the rewrite step in `corrective.mjs`.
3. **Hybrid is not a free win.** It matched meaning-search on hit@1 and was slightly worse on hit@3 and MRR. It earns its keep on exact codes and names in a bigger corpus, and only a measurement on your own data can say.
4. **The corpus is 15 chunks.** With so few, a handful of questions swing every number. Treat this as a method, not a benchmark.

**Corrective loop** (`node corrective.mjs`): "reduced glomerular filtration" first retrieves weakly (best meaning score 0.74, no keyword hit), so `grade` says weak, `rewrite` turns it into "decreased kidney function", the second search finds a keyword and a meaning hit, and the answer's citations all check out. "What is the patient's favourite colour" retrieves weakly three times, uses up its 2 rewrites, and `abstain` says it couldn't find it. That is the correct answer.

## Break it on purpose

| Change | What happens | The lesson |
|---|---|---|
| In `lib.mjs`, make `chartPool` return `chunks` (no filter) and run `node compare.mjs --strict "kidney" pt-1002` | Another practice's patient (`pt-2004`) can be retrieved | Why the filter lives in the search function and the caller can't switch it off |
| In `corrective.mjs`, set `MAX_REWRITES` to `1000` and ask for something that isn't in the chart | LangGraph stops it with `GraphRecursionError` after 25 steps | Your own cap is the graceful exit (`abstain`). LangGraph's recursion limit is only the safety net, and it throws |
| In `corrective.mjs`, set `MIN_MEANING` to `0.5` | The favourite-colour question now passes grading, so the model is asked to answer from irrelevant notes. Here it happens to decline, and `check_citations` still says "ok (0 cited)" | A grading threshold is a decision: tune it on labelled questions. And a citation check that passes on zero citations is weak: a real one should demand at least one citation for any claim |
| In `lib.mjs`, remove the `.filter((r) => r.score > 0)` inside `rrf`, then run `node eval.mjs` | Hybrid hit@3 goes **up**, from 0.83 to 1.00 | Not a win: a keyword search that matched nothing now votes with chunks in ID order, and in a 9-chunk pool they happen to include the right one. A tiny corpus can make a bug look like an improvement, which is why you test on more data |
| Rename the node `write_answer` to `answer` | LangGraph refuses: a node can't share a name with a state field | A real gotcha of `StateGraph` |

## The same thing with LlamaIndex + Qdrant + Ollama

Same 15 chunks, same filter, same 12 questions. LlamaIndex (a RAG framework) does the embedding and searching calls, Qdrant (a vector database) stores the vectors and applies the filter, Ollama runs the models.

**Set up once:**

```bash
ollama pull nomic-embed-text    # embedding model, about 270 MB
ollama pull gemma4:12b          # chat model, only for ask.py
docker run -d --name rag-lab-qdrant -p 127.0.0.1:6333:6333 -v rag-lab-qdrant:/qdrant/storage qdrant/qdrant
cd llamaindex && uv sync
```

Later, `docker start rag-lab-qdrant` and `docker stop rag-lab-qdrant`. The Qdrant dashboard, where you can browse the stored chunks, is at http://localhost:6333/dashboard.

**Run it,** from `llamaindex/`:

| Command | What it does |
|---|---|
| `uv run eval.py` | Scores meaning search on the 12 questions, once per embedding model. Add `--strict` for one patient at a time |
| `uv run ask.py` | Full RAG: retrieves from pt-1002's chart, then a local model answers with citations |
| `uv run ask.py "heart pumping well?" pt-1003` | Your own question, about one patient |
| `uv run ask.py "what GFR range is stage 4"` | No patient: searches the guidelines |

Read [rag.py](llamaindex/rag.py) first. It is four numbered steps: embed, make nodes, store, search.

**Results** ([RESULTS-llamaindex.txt](RESULTS-llamaindex.txt)), meaning search:

| | by hand, embeddinggemma | LlamaIndex + Qdrant, embeddinggemma | LlamaIndex + Qdrant, nomic-embed-text |
|---|---|---|---|
| hit@1 | 0.83 | 0.83 | 1.00 |
| hit@3 | 0.92 | 0.92 | 1.00 |
| MRR | 0.90 | 0.90 | 1.00 |

How to read it:

1. **The first two columns are identical, and they should be.** Same vectors, same filter, same cosine similarity. A framework and a vector database don't make retrieval smarter. They give you storage, filtering at scale and less plumbing.
2. **The third column changes only the embedding model, and that moved the numbers.** nomic got all five paraphrases first, including "worsening renal impairment". On 12 questions that is a hint to test it on more data, not proof it is the better model.
3. **Reproduce first, then change one thing.** If we had switched to LlamaIndex and nomic in one step, it would have looked like LlamaIndex improved retrieval.

**What the framework hid,** found while porting:

| Surprise | What we did |
|---|---|
| It pastes a node's metadata (patient ID, date, hash) in front of the text before embedding it | `excluded_embed_metadata_keys` in `to_node` |
| Its metadata filters don't accept booleans | `verifiedSource` is stored as 1 or 0 |
| Qdrant only takes UUIDs (Universally Unique Identifiers) or integers as IDs | A UUID made from the `chunkId`; the real ID stays in metadata |
| With no LLM (Large Language Model) configured, it reaches for OpenAI | `Settings.llm` is set explicitly |
| Each embedding model wants its own query and document prefix | `MODELS` in `rag.py` |

**Break it on purpose:** delete the `excluded_embed_metadata_keys` line and run `uv run eval.py` (the gemma column then needs mlx-serve running, since the texts are new). Gemma's hit@1 goes from 0.83 to 0.92. No error, no warning, a better-looking score, and you are now partly searching on patient IDs and dates. This is why you reproduce a known number before trusting a framework.

## What is still missing

Nothing here uses pgvector (which the SPEC designs; Qdrant stands in above), hybrid search inside Qdrant, a reranker model, chunking experiments, or an LLM judge for faithfulness. They are the next steps if you want to go further.
