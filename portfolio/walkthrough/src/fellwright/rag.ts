// "Where RAG fits", for Fellwright & Quist. Step 5b is a real retrieval node: retrieve_guidelines searches the client's verified guideline PDF
// (62 PDFs cut into 682 clauses by scripts/assets/ingest_ocg.py), by meaning (embeddings saved ahead of time, step 5c). No model writes anything.
import type { RagNotes } from "../rag";

export const RAG: RagNotes = {
  about: "Fellwright has a real retrieval step: retrieve_guidelines (step 5b). The 62 guideline PDFs were cut into 682 clauses once, before the graph runs. The step searches only the one VERIFIED guideline for this client, by meaning (embeddings, step 5c), with a keyword fallback. The typed rules and the validator still decide; the clauses are the evidence shown beside them.",
  rest: {
    kind: "not",
    line: "Recorded time, rate caps and the billing partner's approval decide here, in code and records.",
    what: ["A bill line is right or wrong against recorded time and a numeric cap. That is validated in code, line by line. A search is not part of that decision."],
    say: "Caps are checked in code. Retrieval finds the clause that explains why a line was rejected.",
  },
  nodes: {
    enrich: {
      kind: "built", stages: ["filter"],
      line: "The filter-first half: the one VERIFIED guideline for this client, as typed fields. The retrieval step after it uses the same database row.",
      what: [
        "What it does: fetches the client's verified guideline as typed fields (rate caps, auto-submit allowed) and the money left. The query has no version parameter.",
        "Why it matters for RAG: the search in the next step takes the guideline id from this same row, so the PDF it searches can never disagree with the rules the validator uses.",
      ],
      say: "The filter follows the system of record, not a label in the index.",
    },
    retrieve_guidelines: {
      kind: "built", stages: ["chunk", "embed", "index", "filter", "retrieve", "assemble"],
      demo: { label: "Try it: PDFs → clauses → keyword vs meaning search", href: "chunking-demo.html" },
      line: "Searches the verified guideline PDF for the clauses behind each rule: six fixed questions, one best clause each.",
      what: [
        "Built once, before the run: scripts/assets/ingest_ocg.py cuts all 62 PDFs into 682 clauses (one per numbered section, one per lettered item in section 3), keeps the page and PDF on each, and checks that the PDF text agrees with the reviewed rules. embed-ocg.ts then turns the 117 distinct clause texts into 768-number vectors with a local embedding model and saves them next to the index, so the graph never calls the server.",
        "Filter first: the search resolves the one VERIFIED guideline from the database. It has no version or status parameter, so a stale PDF can't be returned. Harborline's 2024 PDF says $450 for a partner; the current one says $475. Both are in the index on purpose.",
        "Retrieve: cosine similarity (closeness in meaning) between each fixed question and each clause, one best clause per question, anything under 0.65 dropped. That floor was measured: the right clause never scored under 0.70, an off-topic question never over 0.60. If a question has no saved vector and the server is down, it falls back to keyword ranking (BM25) and says so. The questions are fixed and come from the typed rules, never from the client's email.",
        "Assemble: the clauses, with chunk id, clause number and page, go into state.guidelines.",
      ],
      watch: ["Case 4's fake 'OCG v2027' attachment is never indexed (the ingest script fails if it is), and the search wouldn't return it if it were: it isn't the VERIFIED row.", "Embeddings are sensitive to wording: the same six questions written as plain sentences found the right clause 10 times in 12, and in the guideline's own words 12 in 12. On this tiny corpus meaning search beat keyword and plain hybrid (rag-lab/eval-ocg.mjs); that is a demonstration, not a benchmark."],
      say: "The index keeps history on purpose. The search decides what is current, from the database, in code the model can't switch off.",
    },
    draft_invoice: {
      kind: "not",
      line: "The model turns time entries into invoice lines. The retrieved clauses are not in its prompt in this lesson.",
      what: ["Passages from the guideline could go into this prompt, as in Wrenfield. Here the typed rules already cover what the drafter needs, and it replays a stored reply."],
    },
    validate_invoice: {
      kind: "built", stages: ["assemble"],
      line: "Every line is checked in code. Each violation also carries the guideline clause behind it (an explanation, not a citation check).",
      what: ["The check is plain code against recorded time and caps, and it never reads the retrieved text to decide. After it decides, it labels each violation with the clause that explains it (state.violationSources), for example 'OCG-HMI-2026 §4 p.1' for a billed internal conference and 'OCG-HMI-2026 §2 p.1' for a rate over the cap (case 2, first draft)."],
      watch: ["The label comes from the clauses this run retrieved from this client's current guideline. It is an explanation, not a rule, and nothing checks that the label is the best clause."],
    },
    route_submission: {
      kind: "not",
      line: "Whether the agent may send alone is a fixed rule, not something to look up.",
    },
  },
};
