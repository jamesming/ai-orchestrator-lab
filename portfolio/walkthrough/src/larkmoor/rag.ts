// "Where RAG fits", for Larkmoor. Larkmoor really retrieves: 2,451 clause chunks from 150 contracts, searched with BM25 (Best Matching 25, a keyword ranking).
// Its graph does NOT use embeddings; the runnable rag-lab shows what they add, on Wrenfield's chunks.
import type { RagNotes } from "../rag";

export const RAG: RagNotes = {
  about: "Larkmoor retrieves from its signed contracts: 2,451 clause chunks from 150 PDFs, searched one film at a time. Only EXECUTED contracts can be searched; drafts and unsigned paper are out before ranking. The retrieved clauses are evidence. Plain code decides what is clear, conflicting or held back. The SPEC designs hybrid search (BM25 plus embeddings, then a rerank to 6); the lesson builds BM25 only.",
  rest: {
    kind: "not",
    line: "Plain code and the rights system decide here; retrieved clauses were only evidence.",
    what: ["Whether a film is free to license is a rule applied to records (windows, territories, music), not something to ask a model. Retrieval supplies the clause text so a person and a checker can see why."],
    say: "Retrieval finds the clause; code decides what it means for the deal.",
  },
  nodes: {
    extract: {
      kind: "built", stages: ["filter"],
      line: "Turns the email into a typed request: the territory, the dates and the film names. Those feed the search's query.",
      what: ["Search needs to know which films and which territory. They come out of the email here, as typed fields. Next, each film name is looked up in the catalog to get its ID; an unknown name stops the run."],
      watch: ["Only the film and the territory come from the email. The rule that only EXECUTED contracts are searched is fixed in code, so nothing in an email can change it."],
    },
    retrieve_rights: {
      kind: "built", stages: ["filter", "retrieve", "assemble"],
      demo: { label: "Try it: PDFs → chunks → search", href: "chunking-demo.html" },
      line: "The RAG node: for each film, search its executed contract chunks (BM25), keep the top 6 as evidence.",
      what: [
        "`searchContracts` takes the 2,451 chunks and keeps only those with status EXECUTED and this film's ID. Then it ranks them with a fixed query built from the film, the territory and words like 'holdback', 'excluding music' and 'exclusive'.",
        "There is no `status` parameter on the function. A caller cannot ask for DRAFT contracts, which is the filter-first rule.",
        "The result is `evidence`: the chunks per film, saved in the state for the next nodes to quote.",
      ],
      watch: [
        "Keyword search finds the clause only if the query shares its words. A contract that says 'carve-out' where the query says 'excluding' would rank low. Embeddings or a rewrite step are the usual remedies.",
        "A fixed query is predictable and testable, but it can't adapt. The corrective loop in rag-lab shows the adaptive version.",
        "Chunks carry metadata found at ingest (clause type, page, a parsed `restriction` with excluded territories). Good metadata does more for retrieval than a clever ranking.",
      ],
      say: "The status filter is inside the search function, so no caller can switch it off. A draft contract can't give rights.",
    },
    rights_route: {
      kind: "not",
      line: "A router in plain code reads the evidence and decides each film's verdict.",
      what: ["For each film: clear to offer, already promised to someone else (a conflict), or held back for a music problem (a carve-out). This is where 'retrieval finds, code decides' shows most clearly."],
      say: "I don't ask the model whether a film is free. I retrieve the clauses and apply the rule in code.",
    },
    record_carveouts: {
      kind: "not",
      line: "RAG's honest way out: the films that can't be offered are written down, with reasons.",
    },
    draft_deal: {
      kind: "built", stages: ["assemble", "generate"],
      line: "The model drafts the deal lines, citing the retrieved clause IDs behind each one.",
      what: ["The model is given the clauses retrieved for the films that can be offered, each with its chunk ID, and must cite them. In the walkthrough this replays a stored model reply; the checks in the next node apply either way."],
      watch: ["A draft is a proposal. The numbers and the citations are checked in the next node."],
    },
    validate_deal: {
      kind: "built", stages: ["check"],
      line: "The citation check, plus every number: a cited chunk must have been retrieved, and must belong to that film.",
      what: [
        "`CITATION_MISSING`: a line with no citation. `CITATION_NOT_RETRIEVED`: a cited chunk this run never retrieved (a made-up source). `CITATION_UNSUPPORTED`: the chunk was retrieved, but for a different film.",
        "The same node recomputes every fee and total from the rate card. The model proposes; code verifies.",
      ],
      say: "Citations are verified by code against what this run actually retrieved, so an invented source fails before a person sees it.",
    },
    register_deal: {
      kind: "not",
      line: "The checked deal lines are stored in the rights system before any person decides.",
    },
  },
};
