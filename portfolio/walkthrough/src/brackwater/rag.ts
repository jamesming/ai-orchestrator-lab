// "Where RAG fits", for Brackwater. Step 5b is a real retrieval node: retrieve_references searches the insurer's two reference PDFs
// (the rating manual and the authority grant): 10 sections. BM25 only, no embeddings, no model. The corpus is tiny, so the value is provenance, not ranking.
import type { RagNotes } from "../rag";

export const RAG: RagNotes = {
  about: "Brackwater has a real retrieval step: retrieve_references (step 5b), over a very small corpus: two PDFs (the rating manual and the authority grant) cut into 10 sections. Ranking ten sections teaches little, and there is only one version of each document, so the version filter excludes nothing today. What the step gives is provenance: this section, this page, this PDF. Rating is still arithmetic on database tables, and authority is still a signed grant checked in code.",
  rest: {
    kind: "not",
    line: "Tables and written rules decide here, and that is on purpose: money and authority must not depend on a search.",
    what: ["Rating is arithmetic on tables, and authority is a signed grant with fixed limits. Both are looked up by key and recalculated in code. The PDFs are checked against those tables when the index is built, so text and tables can't drift apart unnoticed."],
    say: "I use RAG for provenance and keep prices and limits in tables where they can be recalculated.",
  },
  nodes: {
    enrich: {
      kind: "built", stages: ["filter"],
      line: "Exact lookups (broker, claim ledger, inspection history). The retrieval step after it searches the documents the database says are active.",
      what: ["What it does: compares the broker's loss run with the company's claim ledger and finds the last inspection date, all by exact key.", "Why it matters for RAG: nothing the broker sends reaches the index. The retrieval step reads its documents from the insurer's own reference folder."],
      say: "Exact lookups for numbers; retrieval for the wording behind them.",
    },
    retrieve_references: {
      kind: "built", stages: ["chunk", "index", "filter", "retrieve", "assemble"],
      line: "Searches the rating manual and the authority grant: seven fixed questions, one best section each.",
      what: [
        "Built once, before the run: scripts/assets/ingest_reference.py cuts the 2 PDFs into 10 sections (a table stays whole inside its section) and checks 31 rates, factors, schedule modifiers and grant limits against the database. If a PDF and a table disagree, the build fails.",
        "Filter first: the search has no document id or version parameter. The database says which manual and which grant are active, and only those are searched. Today that excludes nothing: there is one version of each. Nothing was invented to make the filter look busy.",
        "Retrieve: BM25 (a keyword ranking), one best section per question, zero-score sections dropped. Every submission gets the same seven sections, because neither the questions nor the documents depend on the submission.",
        "Assemble: the sections, with chunk id, section, page and PDF, go into state.references.",
      ],
      watch: ["A broker-sent PDF (step 4's input, and case 4's attack) is never indexed: the ingest script only reads fixtures/reference/.", "Never let retrieved text replace a table value. The premium is computed from the tables in code.", "With ten sections this is closer to a lookup with provenance than to search."],
      say: "On a corpus this small the honest claim is provenance, not ranking.",
    },
    draft_rating: {
      kind: "not",
      line: "The model proposes the rating worksheet from tables. Retrieved text would add noise, and a chance to quote a stale rate.",
      what: ["The worksheet comes from the rating tables. The next node recalculates all of it in code, which is a stronger check than any citation."],
    },
    validate_rating: {
      kind: "not",
      line: "Every number is recalculated in code. If a RAG step existed, this is where its citations would also be checked.",
      what: ["Retrieved sections are not part of this check. If the draft cited them, the check would be the same as Wrenfield's: a cited passage must be one this run retrieved."],
    },
    route_authority: {
      kind: "built", stages: ["assemble"],
      line: "authorityReasons decides in code. Each reason it gives also carries the grant row behind it.",
      what: ["Whether the agent may bind alone comes from the signed grant's limits, checked in code. After that decides, each reason code (PREMIUM_OVER_AUTHORITY, INSPECTION_STALE...) is labelled with the grant row this run retrieved, for example 'AG-2026-BRK §A p.1: Premium at most $25,000.00' (state.reasonSources)."],
      watch: ["The label explains the reason; it never decides it."],
    },
    build_decision_packet: {
      kind: "fit", stages: ["check"],
      line: "Would fit: show the underwriter the manual passages behind each flag, not just the flag.",
      what: ["The one-page summary lists reasons. With retrieval, each reason could link to the passage that supports it, so a senior underwriter can verify in a click."],
      say: "Citations aren't only for the model's checker. They're for the person who has to sign.",
    },
  },
};
