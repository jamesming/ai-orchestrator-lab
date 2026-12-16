// "Where RAG fits", for Corvane. Step 5b is a real retrieval node: retrieve_references searches this shipment's own reference PDFs
// (stability summary for its SKU, its carrier's contract, the SOP): 23 clauses from 7 PDFs. BM25 only, no embeddings, no model.
import type { RagNotes } from "../rag";

export const RAG: RagNotes = {
  about: "Corvane has a real retrieval step: retrieve_references (step 5b). Seven PDFs (five stability summaries, the carrier contract, the SOP) were cut into 23 clauses once, before the graph runs. The step searches only the documents that belong to this shipment: its product's stability summary and its carrier's contract. The decision still rests on numbers recalculated from the logger's raw readings and on a signed delegation, so the clauses are evidence shown beside them.",
  rest: {
    kind: "not",
    line: "Recalculated numbers and a signed delegation decide here. A product release must not hinge on a search result.",
    what: ["Minutes above 8 °C come from the logger's readings. Whether the agent may act alone comes from fixed rules. Both are checked in code, and neither is delegated to a search."],
    say: "Where a wrong answer releases bad product, I use code and records. RAG helps the person who decides.",
  },
  nodes: {
    enrich: {
      kind: "built", stages: ["filter"],
      line: "The filter-first half: the shipment's SKU and carrier, from the database. The retrieval step after it uses the same row.",
      what: ["What it does: fetches who held the cargo, the product's limits and whether the thermometer can be trusted, all by exact key.", "Why it matters for RAG: the search in the next step takes the shipment id and reads the SKU and contract from the same records, so the documents it searches can't disagree with the numbers used."],
      say: "The filter follows the system of record, not the email.",
    },
    retrieve_references: {
      kind: "built", stages: ["chunk", "index", "filter", "retrieve", "assemble"],
      demo: { label: "Try it: PDFs → clauses → search", href: "chunking-demo.html" },
      line: "Searches this shipment's stability summary, its carrier's contract and the SOP: seven fixed questions, one best clause each.",
      what: [
        "Built once, before the run: scripts/assets/ingest_reference.py cuts the 7 PDFs into 23 clauses, keeps the page and PDF on each, and checks the database against the PDF text (budget hours, SLA and liability limits, delegation limits). It also fails if a clause ends on a bare number, so a limit is never cut off from its unit.",
        "Filter first: the search has no SKU or contract parameter. It reads them from the shipment's row. BX-220's stability summary can never be returned for a CT-9 shipment.",
        "Retrieve: BM25 (a keyword ranking), one best clause per question, zero-score clauses dropped.",
        "Assemble: the clauses, with chunk id, clause number and page, go into state.references.",
      ],
      watch: ["Case 3 attaches its own 'stability summary' to the email. The ingest script only reads fixtures/reference/, so that file is never indexed and can't be retrieved.", "With 23 clauses, the ranking teaches little: the value is the filter and the provenance (this clause, this page, this PDF).", "Calibration certificates are left out on purpose. get_calibration returns them as records."],
      say: "Retrieve the clause for the Qualified Person to read, and recalculate the number in code.",
    },
    draft_analysis: {
      kind: "not",
      line: "The model proposes events, minutes and money from the readings. The next node recomputes all of it.",
    },
    validate_analysis: {
      kind: "not",
      line: "Every number is recalculated from the raw readings. This is a stronger check than a citation.",
      what: ["Retrieved clauses are not part of this check. If the draft cited them, a citation check would sit here next to the arithmetic."],
    },
    liability_route: {
      kind: "fit", stages: ["retrieve", "check"],
      line: "Today: custody decides whose problem it is. RAG would add the contract clause that says so.",
      what: ["Liability follows who held the cargo at the time of each event. A retrieved clause from the carrier contract could be attached to the claim as the reason, for a human to read."],
      watch: ["The decision stays with code and custody records. The clause is the explanation, not the verdict."],
    },
    route_disposition: {
      kind: "built", stages: ["assemble"],
      line: "The routing rules decide in code. Each reason it gives also carries the clause behind it.",
      what: ["Whether the agent may act alone comes from fixed rules and the signed delegation. After the rules decide, each reason code (FREEZE_EVENT, CHARGEBACK_OVER_DELEGATION...) is labelled with the clause this run retrieved, for example 'SOP-QA-114 §2 p.1' (state.reasonSources)."],
      watch: ["The label explains the reason; it never decides it. Nothing checks that the label is the best clause."],
    },
    build_packet: {
      kind: "fit", stages: ["check"],
      line: "Would fit: show the Qualified Person the passages behind each flag, not just the flag.",
      what: ["The page for the Qualified Person is where a citation matters most: a person signs off on product quality, and should see the source sentence."],
    },
  },
};
