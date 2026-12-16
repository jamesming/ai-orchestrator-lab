# Learn RAG (Retrieval-Augmented Generation), and where it sits in a LangGraph graph

![What RAG is, in one picture](images/rag/what-is-rag.png)

*The picture above: Krea-2 Turbo painted the scenes; the words and the flowchart are drawn in code.*

**Who this is for:** you can already build a LangGraph graph (nodes, edges, state, a conditional edge, a capped loop, `interrupt()`), and you want RAG (Retrieval-Augmented Generation) to click, well enough to build it and to talk about it in an interview for an AI orchestrator job.

**The one thing to take away:** RAG is not a LangGraph feature. It is a pattern: *find the passages that matter, give them to the model, make it answer from them, and check that its sources are real.* In LangGraph that pattern is just a few nodes and edges, and the interesting design work is what you wire around the search.

## How to use this

| Step | What | Time |
|---|---|---|
| 1 | Read this page | 25 min |
| 2 | Run [rag-lab](rag-lab/README.md): keyword vs meaning vs hybrid search, an eval, and a corrective-RAG graph, on real chunks | 15 min |
| 3 | Open Wrenfield's [step page](wrenfield-health/graph-steps.html) at step 5 and open the **Where RAG fits** band (⤢). Then do the same for Larkmoor's `retrieve_rights` and Fellwright's `retrieve_guidelines` | 25 min |
| 4 | Click through a company that does **not** retrieve (Brackwater, `enrich`) and read why | 10 min |
| 5 | Answer the interview questions in [section 10](#10-interview-questions) out loud | 20 min |

Every step on every company's step page now has a **Where RAG fits** band under "Your job as the developer". It says whether the lesson really does RAG at that node (**Built here**), where RAG would plug in (**Would fit here**, a design and not code), or that the node isn't RAG on purpose (**Not RAG**).

---

## 1. The problem RAG solves

A language model knows what it was trained on. It has never read this company's contracts, this patient's chart or last night's runbook. You have three options:

| Option | Why it falls short |
|---|---|
| Put everything in the prompt | It doesn't fit, it costs money every call, and models get worse at using a huge prompt |
| Fine-tune (retrain) the model on your documents | Slow and costly, and the knowledge goes stale the day a document changes. Hard to show *where* an answer came from. Can't keep one customer's data apart from another's |
| **RAG: look up the few relevant passages at question time** | Fresh (change the document, change the answer), cheap, citable, and access control can be enforced in the lookup |

RAG gives you a way to say "the answer is this, **and here is the line it came from**", and in regulated work (health, law, insurance, banking) that is the whole point.

## 2. The pipeline

Two phases. The first happens once (and again when documents change); the second happens on every question.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart LR
  subgraph before["Before any question"]
    direction LR
    D[Documents] --> C[Chunk] --> E[Embed] --> I[(Index)]
  end
  subgraph each["For every question"]
    direction LR
    Q[Question] --> F[Filter] --> R[Retrieve] --> A[Assemble the prompt] --> G[Generate] --> K[Check the citations]
  end
  I -.-> R

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

| Stage | What it does | The decision worth explaining | In this portfolio |
|---|---|---|---|
| **Chunk** | Cut documents into passages | Size and where to cut. By clause or section beats by character count. Keep metadata (date, author, source, version, who may see it) on every chunk | Wrenfield cuts notes by section (assessment, plan, history). Larkmoor cuts contracts by clause, with the clause type and parsed restrictions as metadata |
| **Embed** | Turn each passage into a list of numbers (an *embedding*) so that passages with similar meaning are close together | Which model. Embeddings blur exact strings such as codes and IDs | **Built** in Wrenfield (nomic-embed-text) and Fellwright (embeddinggemma). [LangChain lesson 5](langchain/LEARN-LANGCHAIN.md) builds a retriever by hand on Larkmoor chunks, outside a graph, and [rag-lab](rag-lab/README.md) wires embeddings into the comparison and the corrective graph |
| **Index** | Store passages, vectors and metadata so they can be searched fast | One database (Postgres with pgvector) or a separate vector store. Re-index when documents change; version the index when the embedding model changes | **Built** in Wrenfield with Qdrant ([step 12b](wrenfield-health/LEARN-LANGGRAPH.md#step-12b-put-the-search-on-a-vector-database)). The other lessons read files. No index versioning yet |
| **Filter** | Decide what the asker may see, **before** ranking | In code the model can't switch off. The most important rule in the whole pattern | **Built.** Wrenfield's `visibleToSession`; Larkmoor's `status = EXECUTED` inside `searchContracts` |
| **Retrieve** | Find the best few passages | Keyword, meaning or both; how many; a score below which you return nothing | **Built** with BM25, with embeddings in Fellwright, and with a vector database in Wrenfield. rag-lab compares keyword, meaning and a hybrid |
| **Assemble** | Put the passages into the prompt, each with its ID, within a size budget | What to drop when it's too long, and telling the user when you dropped something | Passages go in with their chunk IDs. Wrenfield's SPEC designs a token budget per block |
| **Generate** | The model writes an answer using only those passages, naming the passage for each claim | The instruction ("answer only from these; say if they don't answer") | The lessons replay a stored model reply (a real model can be switched in) |
| **Check** | Code verifies that every cited ID was really retrieved | Without this, "citations" are decoration | **Built.** `CITATION_NOT_RETRIEVED` and friends |

## 3. Keyword, meaning, hybrid

**Keyword search.** Larkmoor, Brackwater and Corvane use BM25 (Best Matching 25); Fellwright uses it only as a fallback, and Wrenfield keeps it behind `WREN_SEARCH=bm25` to compare. It scores a passage by how many of the query's words it contains, weighted so rare words count more and long passages don't win just by being long. Exact, fast, explainable, and great for codes, names and IDs. It only knows exact words: it can't tell that "renal" and "kidney" mean the same.

**Meaning search.** An embedding model turns text into a list of numbers (768 of them for the model in rag-lab). Close lists mean close meaning, measured with *cosine similarity*. It finds "heart pumping weakly" for "ejection fraction 30 percent". But it blurs exact strings (`I12.9` and `I12.8` look alike), and every model has blind spots.

**Hybrid search.** Run both and merge. The standard merge is RRF (Reciprocal Rank Fusion): each ranking gives a passage `1 / (60 + rank)` points and the points are added. It never needs the two scores to be comparable, which they aren't.

What [rag-lab](rag-lab/README.md) measured on 12 labelled questions over Wrenfield's 15 chunks:

| | keyword | meaning | hybrid |
|---|---|---|---|
| hit@1 | 0.67 | 0.83 | 0.83 |
| hit@3 | 0.67 | 0.92 | 0.83 |
| MRR (Mean Reciprocal Rank) | 0.67 | 0.90 | 0.87 |
| Paraphrase questions, right chunk first | 1 of 5 | 3 of 5 | 3 of 5 |
| Exact words, guideline questions, exact codes | all right | all right | all right |

Read it carefully:

- Keyword search is fine when the asker uses the document's words, and **fails silently** when they don't: BM25 scored every chunk 0 for "worsening renal impairment" and still returned three chunks, in ID order. Code must treat a score of 0 as "nothing found".
- Meaning search fixed most paraphrases and still ranked the right chunk 4th on one. Small models are weak on clinical synonyms.
- Hybrid was **not** better here. Hybrid isn't magic. It helps in a bigger corpus where exact names and paraphrases both matter, and you only find out by measuring on your own data.
- 15 chunks is a toy. The method is what to take away.

## 4. Filter first

Of everything above, this is the point to be sure of, because it's where RAG systems leak data.

> **Decide who may see what before anything is ranked, in code the model cannot change.**

Wrenfield's search (Step 5) takes the tenant (the practice) and patient from the **signed session**, never from anything the model writes, then keeps only chunks that match, come from a verified sender and were read with enough confidence (OCR, optical character recognition, at least 0.80). There is no parameter to turn any of that off. Larkmoor's `searchContracts` (Step 5) has no `status` parameter at all, so no caller can ask for DRAFT contracts. In Wrenfield's Step 12 (the MCP server) there is a test: ask the search tool for another patient by adding a `patientId` argument and it is **refused** (the tool's schema is strict and has no such field).

Why a prompt isn't enough: "do not show other patients' data" is a request to a text predictor. A filter is a fact about the data.

| Filter | Stops |
|---|---|
| Tenant / customer | One customer's passage turning up in another's answer |
| Patient / client / loan / lease | A passage from a different case of the same customer |
| Verified source | A stranger's email or fax becoming "evidence" (prompt injection through the index) |
| Version and effective date | Answering from last year's guideline or a superseded amendment, with a confident citation. **Stale documents are the classic RAG failure** |
| Status (EXECUTED, VERIFIED, current) | A draft contract giving rights |

And one more rule that matters: the agent has **no tool that writes to the index**. Retrieval poisoning needs a write path; there isn't one.

## 5. RAG inside a LangGraph graph

Retrieval is one node. The shapes below are what you wire around it. Each is a small graph you can draw.

### 5.1 Plain RAG

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart LR
  S([START]) --> ret[retrieve] --> gen[generate] --> chk[check_citations] --> E([END])

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

State: `question`, `session`, `evidence` (the retrieved chunks), `answer`. This is Larkmoor's `retrieve_rights` → ... → `validate_deal` with the code-decided routing between them.

### 5.2 Agentic RAG: the model decides whether to search again

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart LR
  S([START]) --> inv{investigate}
  inv -- wants another search --> tool[run_tool] --> inv
  inv -- enough, or out of budget --> next[draft_review]

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

**Built in Wrenfield** (Step 13, `investigate` ⇄ `run_tool`). The model only returns a *request*; code checks it and runs the search through a tool server. The loop has a budget (a turn counter) and records `TOOL_BUDGET_EXHAUSTED` if it runs out. This is the most common pattern in job postings that say "agentic".

### 5.3 Corrective RAG: grade what came back, rewrite, retry, or give up

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart LR
  S([START]) --> ret[retrieve] --> gr{grade}
  gr -- good --> wa[write_answer] --> cc[check_citations] --> E([END])
  gr -- weak, tries left --> rw[rewrite] --> ret
  gr -- weak, out of tries --> ab[abstain] --> E

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

**Built in [rag-lab/corrective.mjs](rag-lab/corrective.mjs), runnable.** Here is a real trace of it (the same file is saved as [RESULTS-corrective.txt](rag-lab/RESULTS-corrective.txt)):

```text
1. retrieve "reduced glomerular filtration" → note-0914#plan (meaning 0.74), note-0914#assessment (meaning 0.70)
2. grade → weak (needs a keyword hit or meaning ≥ 0.74)
3. rewrite (model) → "decreased kidney function"
4. retrieve "decreased kidney function" → note-0914#plan (keyword 0.38 + meaning 0.76), note-0914#assessment (keyword 0.35 + meaning 0.79)
5. grade → good
6. write_answer (model)
7. check_citations → ok (3 cited, all retrieved)
```

Four things to notice, each of which is an interview answer:

1. `grade` is **plain code**, not a model. Cheaper, repeatable, testable. (A model can grade too; start with code.)
2. `rewrite` counts toward a **cap** (2). Without one, LangGraph's own recursion limit (25 steps) stops the loop with an error, which is the safety net, not the design.
3. The way out is `abstain`. "I couldn't find that" is a correct answer, and it's what a regulated product wants.
4. A node can't share a name with a state field (that's why the node is `write_answer`, not `answer`).

### 5.4 Routed RAG: pick the corpus

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 40, "rankSpacing": 55, "curve": "basis"}}}%%
flowchart LR
  S([START]) --> sup{supervisor}
  sup -.-> ch[chart_agent<br/>patient notes]
  sup -.-> gu[guideline_agent<br/>shared guidelines]
  ch --> sup
  gu --> sup
  sup --> E([done])

  classDef default fill:#f8fafc,stroke:#475569,stroke-width:2px,color:#0f172a
  linkStyle default stroke:#3b82f6,stroke-width:2.5px
```

**Built in Wrenfield Part 2** (step 22). A supervisor that only routes (it reads no chart and calls no tool) picks a specialist, and each specialist has a small tool set. Narrow tools are easier for a model to use correctly and easier to secure: the guideline agent has nothing patient-related to leak. Part 2's parallel version (step 18) sends both searches at once with `Send`.

### 5.5 Groundedness check

The last node in every shape above is `check_citations`. In Wrenfield and Larkmoor it is code: every cited chunk ID must be in the set this run retrieved (`CITATION_NOT_RETRIEVED`), and must belong to the right patient or film (`CITATION_NOT_PATIENT_EVIDENCE`, `CITATION_UNSUPPORTED`). A model-as-judge can check *faithfulness* (does the passage really say that?) on top, but the code check is what catches an invented source, and it costs nothing.

One weakness to know about: rag-lab's `check_citations` says "ok" when the answer cites **nothing**. A real check should require at least one citation for any factual claim.

### 5.6 LangGraph details that matter for RAG

| Detail | Why |
|---|---|
| **`evidence` as a list with a "keep each chunk once" reducer** | Two searches that find the same chunk shouldn't make two copies. Wrenfield's `uniqueChunks` reducer does this, which is what lets parallel searches merge safely |
| **Retrieval as a tool behind a gateway** (MCP, the Model Context Protocol, in the lessons) | The tenant and patient come from the session on the server, so the filter holds even if the model asks for the wrong patient |
| **A counter in state for every loop** | `rewrites`, `turns`, `attempt`. Conditional edges read it |
| **Checkpoints store the evidence** | After a human approves, the record of *what the agent saw* is still there |
| **A node name can't equal a state key** | `answer` as both is an error |

## 6. When **not** to use RAG

This is the part that separates someone who has built these from someone who has read about them.

> **Retrieval finds evidence. Structured records and rules decide.** (Wrenfield's SPEC)

| Use RAG for | Use a table or code for |
|---|---|
| Finding the clause that explains something | The number itself (a price, a cap, a limit) |
| Reading prose a human wrote: notes, contracts, guidelines, runbooks | Anything that must be exactly right and can be recalculated |
| Giving a person the source to verify | Who may approve what (a signed delegation) |
| Questions with fuzzy wording | Joins and lookups by ID |

Across the nine companies: Brackwater's rating is arithmetic on tables; Corvane's minutes above 8 °C come from the logger's raw readings; Fellwright's rate caps are checked line by line against recorded time; Thistlecombe's wire destination comes from the servicing system and **never from a document** (a poisoned "we changed banks" letter is exactly what RAG makes easy to plant). In all of them RAG would *explain*, not *decide*.

## 7. Failure modes, and how each is caught

| Failure | What it looks like | How to catch or prevent it | Where in the portfolio |
|---|---|---|---|
| **Right passage never retrieved** | Confident answer from the wrong passages | Measure retrieval alone (section 8); hybrid search; a rewrite loop | rag-lab `eval.mjs`, `corrective.mjs` |
| **Retrieved but ignored** | The passage was there; the model answered from memory | "Answer only from these passages" instruction; check that each claim cites a passage | Wrenfield `validate_review` |
| **Made-up citation** | A source ID that doesn't exist | Code check: cited ID ⊆ retrieved IDs | `CITATION_NOT_RETRIEVED` |
| **Wrong tenant / patient** | One customer's data in another's answer | Filter first, from the session | Wrenfield `visibleToSession` |
| **Stale document** | A confident answer from a superseded version | Filter on version, status and date | Fellwright (built): the search reads the VERIFIED guideline from the database; the 2024 PDF is indexed but unreachable. Brackwater (built): the active manual and grant come from the database too, but today there is one version, so the filter excludes nothing |
| **Poisoned document** | A planted passage steers the answer | Verified sources only; no write path to the index; sanitize retrieved text | Wrenfield `verifiedSource: false`; Larkmoor: attachments never indexed |
| **Two true passages disagree** | A confident answer picks one | Surface the conflict to a person | Wrenfield `check_evidence` |
| **Nothing relevant exists** | The model answers anyway | A score threshold and an abstain branch | rag-lab `abstain` |
| **Chunk lost its meaning** | A limit separated from its unit | Chunk by structure; keep tables whole | Corvane (built): the ingest script fails if a chunk ends on a bare number; Brackwater keeps each table whole |
| **Zero-score "results"** | BM25 returns arbitrary chunks when nothing matches | Treat 0 as nothing found | rag-lab `eval.mjs` |

## 8. Evaluating RAG: score the search before the answer

Most bad answers are bad retrieval, so measure retrieval on its own, with labelled questions (a question and the chunk that should come back):

| Metric | Meaning |
|---|---|
| **hit@k** | Was the right chunk in the top k? |
| **recall@k** | Of all the right chunks, how many were in the top k? |
| **MRR** (Mean Reciprocal Rank) | The average of 1 ÷ the rank of the first right chunk. Rewards putting it first |

Then, separately, score the answer: is every claim supported by a retrieved passage (*faithfulness*, sometimes called *groundedness*), is every citation real (code), and did it abstain when it should. Wrenfield's SPEC already measures "suggestions whose citations were retrieved and belong to this patient" (metric M6, target 100%).

[rag-lab/eval.mjs](rag-lab/eval.mjs) is the retrieval half in 60 lines. Keep your labelled set small, honest and growing: every time a real question fails, add it.

## 9. Where RAG fits in each of the nine companies

| Company | Status | Corpus | Where it plugs in |
|---|---|---|---|
| [Wrenfield](wrenfield-health/SPEC.md) | **Built** (Qdrant vector database with nomic-embed-text, filter in the query, citations, agentic loop, routed specialists) | Patient notes, guidelines | `retrieve_evidence`, `investigate` ⇄ `run_tool`, `validate_review` |
| [Larkmoor](larkmoor-pictures/SPEC.md) | **Built** (BM25, EXECUTED filter, citations) | 2,451 contract clauses | `retrieve_rights`, `validate_deal` |
| [Rookhollow](rookhollow-ops/SPEC.md) | Designed in the SPEC (§7), not built in the graph | Runbooks, past incidents | `load_context`, `investigate`, `validate_plan` |
| [Fellwright & Quist](fellwright-quist/SPEC.md) | **Built** (steps 5b and 5c: embeddings with a 0.65 similarity floor and a BM25 fallback, verified-guideline filter read from the database, clause and page on every hit; no generate or citation check) | 62 client guideline PDFs, cut into 682 clauses | `retrieve_guidelines`, then `validate_invoice` labels violations |
| [Brackwater](brackwater-specialty/SPEC.md) | **Built** (step 5b: BM25, active manual and grant read from the database, 10 sections, tables kept whole; no generate or citation check) | Rating manual, authority grant | `retrieve_references`, then `route_authority` labels each reason |
| [Corvane](corvane-cold-chain/SPEC.md) | **Built** (step 5b: BM25, pool joined from the shipment in the database, 23 clauses; calibration certificates and email attachments never indexed; no generate or citation check) | Stability summaries, carrier contract, the SOP | `retrieve_references`, then `route_disposition` labels each reason |
| [Kestrel](kestrel-dubworks/SPEC.md) | Design | Client MSAs (master service agreements), vendor agreements | `enrich`, `validate_quote` |
| [Tallowmere](tallowmere-property/SPEC.md) | Design | Lease text and amendments | `enrich`, `validate_work_order` |
| [Thistlecombe](thistlecombe-bank/SPEC.md) | Design | Loan agreement, title exceptions, lien waivers | `enrich`, `validate_draw` |

Every company's step page has the per-node version of this in its **Where RAG fits** band. Wrenfield, Larkmoor, Fellwright, Brackwater and Corvane really retrieve; Wrenfield (Qdrant) and Fellwright search by meaning. Rookhollow, Kestrel, Tallowmere and Thistlecombe are designs. Don't claim the others do.

## 10. Interview questions

Say each answer out loud, in your own words. The short version is given so you can check yourself.

1. **What is RAG, and why not just fine-tune?** Look up relevant passages at question time and answer from them. Fresher, citable, cheaper to update, and access control can be enforced in the lookup. Fine-tuning teaches style and skills, not facts you can cite.
2. **Walk me through a RAG pipeline.** Chunk, embed, index (once); filter, retrieve, assemble, generate, check (every question).
3. **How do you chunk?** By the document's own structure (clause, section) with metadata attached; too big buries the answer, too small loses meaning; tables kept whole.
4. **Keyword or embeddings?** Both: keyword for exact IDs and codes, embeddings for paraphrase, merged (for example with RRF), then measured on my own labelled questions. I've seen hybrid *not* help on a tiny corpus, so I don't assume.
5. **How do you stop one customer's data reaching another?** Filter before ranking, in code, from the signed session; the model never supplies the tenant; there's no parameter to switch the filter off; a test asks for another tenant and expects a refusal.
6. **How do you know the model's citations are real?** A code check that every cited ID is in the set retrieved in this run, and belongs to the right case.
7. **What if nothing relevant is found?** A threshold and an abstain branch. "I couldn't find that" is a valid output.
8. **How would you evaluate it?** Retrieval first: hit@k and MRR on labelled questions. Then answer quality: faithfulness and citation validity.
9. **Where would you *not* use RAG?** Anything that must be exactly right and can be recalculated: prices, limits, authority. Retrieval finds evidence; records and rules decide.
10. **What goes wrong?** Wrong chunk retrieved; right chunk ignored; stale or superseded document; poisoned document; two true passages that disagree; a score of zero treated as a result.
11. **How does this fit LangGraph?** Retrieval is a node. Around it: a grade node and a capped rewrite loop (corrective), a model-chosen tool loop (agentic), a supervisor that picks the corpus (routed), and a citation-check node. State holds the evidence; reducers merge parallel searches; checkpoints keep what the agent saw.
12. **What would you improve in your own project?** Add a reranker and a tuned score threshold to Wrenfield's vector search, move the BM25-only graphs to embeddings, and grow the labelled eval set. (That's honest: it's exactly what's missing.)

## 11. Practice path

1. Run `node compare.mjs`, then `node eval.mjs`, and read [rag-lab/README.md](rag-lab/README.md).
2. Do each row of the README's **Break it on purpose** table.
3. Run `node corrective.mjs` with five questions of your own. Which ones abstain? Which one is *wrongly* answered? Add it to `eval.mjs`.
4. In Wrenfield's lesson, do Step 5's "See the hole first" (search by a patient's name with and without the filter), then Step 8's citation check, then Step 13's tool loop.
5. Do [langchain/LEARN-LANGCHAIN.md](langchain/LEARN-LANGCHAIN.md) lesson 5 (a retriever with embeddings, on Larkmoor chunks) and say how it differs from the hand-written, filtered `searchChart` in Wrenfield's graph.
6. Pick one "Design" company and build its retrieval node: a corpus from its PDFs, a filter, a citation check, one case. That is the portfolio piece that doesn't exist yet.

## 12. What this portfolio does not yet have

Said plainly, so you don't claim more than is true in an interview:

- **Embeddings in two graphs only.** Wrenfield searches a vector database (Qdrant, lesson step 12b). Fellwright's `retrieve_guidelines` ranks by meaning (step 5c, a local model, saved vectors). Larkmoor, Brackwater and Corvane use BM25 only. On Fellwright's eval (`rag-lab/eval-ocg.mjs`, 36 trials over about 10 clauses per client, questions I wrote) meaning search got hit@3 1.00, keyword 0.78 and plain hybrid 0.83, so the graph uses meaning alone. The same six fixed questions written as plain sentences found the right clause 10 times in 12; in the guideline's own words, 12 in 12 (reworded after seeing the misses). That is a demonstration, not a benchmark.
- **One vector database, at toy scale.** Wrenfield uses Qdrant on 15 chunks. No pgvector, no score threshold, no index versioning.
- **No reranker model.**
- **No chunking experiments** (the chunks are pre-made files).
- **No model-as-judge** for faithfulness.
- **One of the six step-page companies doesn't retrieve at all** (Rookhollow). Its RAG notes are designs. Brackwater's corpus is tiny (10 sections) and its version filter excludes nothing today.
- **Fellwright, Brackwater and Corvane retrieve but never generate.** Their retrieval nodes have no model answer and so no citation check; the clauses only label violations the code already found.

Real retrieval nodes in those three, with recorded runs, would mean rewriting each company's lesson and re-capturing its cases. That is the natural next build.
