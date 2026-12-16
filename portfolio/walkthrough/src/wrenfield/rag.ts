// "Where RAG fits", for Wrenfield. Wrenfield really retrieves: patient notes and shared guidelines, from Qdrant, a vector database (lesson Step 12b).
// Embeddings are nomic-embed-text on Ollama. BM25 (Best Matching 25, a keyword ranking) is still there behind WREN_SEARCH=bm25, to compare.
import type { Rag, RagNotes } from "../rag";

const retrieval: Pick<Rag, "watch"> = {
  watch: [
    "The filter runs before the ranking, in code. The caller has no option to switch off tenant, patient, verified source or readable scan.",
    "Keyword search only knows exact words: 'worsening renal impairment' finds nothing in a note that says 'Kidney function lower'. That is why this searches by meaning. In rag-lab, on these chunks, keyword search got 1 of 5 paraphrase questions right and nomic-embed-text got 5 of 5 (a small test).",
    "Vector search always returns its closest k lines, even when none of them is relevant. This lesson sets no score threshold; a production system would tune one on labelled questions.",
  ],
};

export const RAG: RagNotes = {
  about: "Wrenfield retrieves from two corpora: each patient's chart notes (private to one practice and one patient) and the clinical guidelines (shared by all). Search is by meaning, in Qdrant, a vector database, with the practice and patient filter applied inside the query and checked again in code (Step 12b). The SPEC designs a fuller pipeline (pgvector, hybrid search, a rerank, a token budget); the lessons build the filter, vector search and the citation checks. The thesis in the SPEC: retrieval finds evidence; structured records and rules decide.",
  rest: {
    kind: "not",
    line: "Records and rules decide here; retrieved passages were only evidence for the draft.",
    what: ["This node works from the shared state and fixed rules, not from a search. In a RAG system the model is the part that can be wrong, so the steps that spend money or write to a chart are deliberately plain code."],
    say: "Retrieval finds evidence; structured records and rules decide.",
  },
  nodes: {
    load_context: {
      kind: "built", stages: ["filter"],
      line: "Builds the session (this practice, this patient) that every later search is filtered by.",
      what: ["No search yet. This node reads who is signed in and which patient is open, and puts them in the state as `session`.", "That is the input to the filter. Every search below takes its tenant and patient from `session`, never from anything the model writes."],
      watch: ["If the patient ID came from the model or from an email, a prompt injection could point the search at another patient's chart."],
      say: "The access check lives in the search, and its inputs come from the signed session, not from the prompt.",
    },
    sanitize: {
      kind: "not",
      line: "It protects RAG: outside text is untrusted, and so is anything retrieved from it.",
      what: ["Letters and faxes from outside are screened here. The ones from unverified senders are still stored for a security reviewer, but marked `verifiedSource: false`, and search excludes them on the server, so they can be read and never cited."],
      watch: ["A poisoned document that gets indexed is a poisoned answer later. Screen at the door and filter at search."],
    },
    rules_scan: {
      kind: "not",
      line: "Fixed rules run first, with no search and no model. Their findings become the search queries.",
      what: ["The rules produce findings. (In the main walk, case 3: suggest heart failure, and set aside COPD (chronic obstructive pulmonary disease).) The next node builds its queries from those findings, so retrieval is aimed at something."],
      say: "Rules first, retrieval second: the search is aimed by findings, not by the model's guess.",
    },
    retrieve_evidence: {
      kind: "built", stages: ["filter", "retrieve", "assemble"],
      line: "The RAG node: vector search in Qdrant over this patient's notes and over the guidelines, filtered first. Results are added to `evidence`.",
      what: [
        "Before any question, `npm run wren:index` turns each chunk into a vector and stores it in Qdrant. At this node the query is turned into a vector too, and Qdrant returns the closest chunks.",
        "`searchChart` puts the rules inside the Qdrant query: this practice, this patient, verified senders, OCR (optical character recognition) confidence of at least 0.80. Code checks every returned line again. `searchGuidelines` searches the shared guideline chunks.",
        "The results go into the `evidence` list. The list drops repeats, so a chunk found twice is kept once. Later nodes can quote these chunk IDs, and only these.",
      ],
      ...retrieval,
      say: "I built a LangGraph agent that retrieves from a vector database. The patient filter runs inside the query and is checked again in code. The graph calls an MCP tool, so moving from keyword search to Qdrant didn't change the graph at all.",
    },
    investigate: {
      kind: "built", stages: ["retrieve"],
      line: "Agentic RAG: the model decides whether it needs another search, within a fixed turn budget.",
      what: ["Instead of one fixed search, the model may ask for one more look. It only returns a request; it never runs the search. An empty request means 'I have enough', and the loop ends.", "This is the loop shape of agentic RAG: retrieve, read, decide whether to retrieve again."],
      watch: ["The loop needs a cap. Here it is a turn budget, and `TOOL_BUDGET_EXHAUSTED` is recorded if it runs out."],
      say: "Agentic RAG is a bounded loop where the model asks for more evidence, and code runs the search.",
    },
    run_tool: {
      kind: "built", stages: ["filter", "retrieve", "assemble"],
      line: "Runs the requested search through the tool server. The filter is applied there, from the session.",
      what: ["The request is checked first, then run against `search_chart` or `search_guidelines`. New lines join `evidence`; lines already there are not added twice."],
      watch: ["Ask the search tool for another patient by adding a `patientId` argument and it is refused (the schema is strict and has no such field). Tenant and patient come from the signed session. Isolation is enforced where the data is, not in the prompt."],
      say: "The retriever is a tool behind a gateway, so the isolation rule holds even if the model asks for the wrong patient.",
    },
    check_evidence: {
      kind: "built", stages: ["check"],
      line: "Grades the retrieved evidence: does it agree? A conflict is kept and shown to a person, not resolved by the model.",
      what: ["Two retrieved passages can both be true and still disagree. In case 3, a June note says 'no known cardiac history' while a faxed echo shows a low ejection fraction. Retrieval returned both, correctly, and the conflict is marked on the suggestion.", "In corrective-RAG terms this is the grading step: look at what came back before answering from it."],
      say: "Retrieval can return two true passages that disagree. Surface the conflict; don't let the model pick.",
    },
    record_abstentions: {
      kind: "not",
      line: "RAG's honest way out: say what was not suggested, and why.",
      what: ["When the evidence is thin, the right output is 'not enough evidence', with a next step. (In case 3, an inhaler alone is not a COPD diagnosis.) This is the abstain branch of a corrective-RAG graph."],
      say: "A good RAG system can say 'not enough evidence'. That is a feature, not a failure.",
    },
    draft_review: {
      kind: "built", stages: ["assemble", "generate"],
      line: "The model drafts suggestions from the structured facts and the retrieved evidence, citing chunk IDs.",
      what: ["The prompt holds the patient's facts and the retrieved chunks, each with its ID. The model must cite an ID for every suggestion.", "In the walkthrough this replays a stored model reply (a real model can be switched in); the checks in the next node apply either way.", "The SPEC (section 5) sets a token budget per block and says the screen should show when lower-ranked chunks were dropped. That budget is a design in the SPEC, not a rule this lesson step enforces."],
      watch: ["Everything the model writes here is a proposal. The next node checks it."],
    },
    validate_review: {
      kind: "built", stages: ["check"],
      line: "The citation check: every cited chunk must have been retrieved in this run, and must be patient evidence.",
      what: ["`CITATION_NOT_RETRIEVED`: a cited ID this run never retrieved (made up, or from somewhere it shouldn't be).", "`CITATION_NOT_PATIENT_EVIDENCE`: a guideline can explain a rule but cannot prove this patient has the condition."],
      say: "I check citations in code: the cited chunk must be one this run actually retrieved, for this patient.",
    },
    prepare_packet: {
      kind: "built", stages: ["check"],
      line: "The person is shown the evidence, not just the answer, so they can check it line by line.",
      what: ["Citations are for the human reader too. The packet lists each suggestion with its source lines and what was left out."],
    },
  },
};

// Part 2 (parallel searches, the supervisor, long-term memory) adds nodes the core graph doesn't have, and changes two.
const PART2_NODES: Record<string, Rag> = {
    retrieve_evidence: {
      kind: "built", stages: ["filter", "retrieve", "assemble"],
      line: "Parallel RAG: both searches (chart and guidelines) are sent at once and their results merge into `evidence`.",
      what: ["A router returns one `Send` per search, so the chart search and each guideline search run as separate tasks in the same step. The `evidence` list drops repeats when they merge.", "The filter still runs inside each search. Running them in parallel changes the speed, not the rules."],
      ...retrieval,
    },
    chart_agent: {
      kind: "built", stages: ["filter", "retrieve"],
      line: "A specialist retriever for the patient's notes, with its own small tool set.",
      what: ["One retriever per corpus: this one only has `search_chart`. Smaller tool sets are easier for a model to use correctly, and easier to secure."],
    },
    guideline_agent: {
      kind: "built", stages: ["retrieve"],
      line: "A specialist retriever for the shared guidelines. It cannot touch a patient chart.",
      what: ["It only has `search_guidelines`. The guideline corpus holds no patient data, so there is nothing to leak."],
    },
    supervisor: {
      kind: "built", stages: ["retrieve"],
      line: "Routed RAG: picks which corpus to search next. It reads nothing and calls no tool; it only routes.",
      what: ["The three words it can answer with are the two specialists or done. Routing between sources is a common RAG pattern (documents, database or web)."],
      say: "A supervisor that only routes keeps the retrievers small and the permissions narrow.",
    },
    reject_review: {
      kind: "built", stages: ["index"],
      line: "Writes a memory (what was rejected, by whom, why) to a store, filed under this practice and patient.",
      what: ["Long-term memory is retrieval over what happened before. The namespace starts with the practice and the patient, so it is the same privacy boundary as the chart search.", "A later review reads it back and shows the earlier rejection in the packet."],
      watch: ["Take the patient out of the namespace and one patient's rejected diagnosis appears in another's packet. That is a privacy breach, and a test catches it."],
    },
};

// Part 2 replaces the investigate / run_tool loop with a supervisor and two specialists, so those two notes don't apply there.
const { investigate: _a, run_tool: _b, ...CORE_KEPT } = RAG.nodes;
export const RAG2: RagNotes = { ...RAG, nodes: { ...CORE_KEPT, ...PART2_NODES } };
