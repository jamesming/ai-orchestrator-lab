// A corrective-RAG graph, small enough to read in one sitting.
//
//   START → retrieve → grade ─◇─ good ──────────→ write_answer → check_citations → END
//                        ▲     └─ weak, tries left → rewrite ─┘   (a capped loop)
//                        │     └─ weak, no tries left ──────────→ abstain → END
//
// Run:  node corrective.mjs                       (the default: a weak first search that the rewrite fixes)
//       node corrective.mjs "your question" pt-1002
// The rewrite and the answer use the local model if one is running (CHAT_URL), and fall back to plain code if not.
import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { chartPool, bm25, semantic, short } from "./lib.mjs";

const CHAT_URL = process.env.CHAT_URL ?? "http://127.0.0.1:11235/v1/chat/completions";
const CHAT_MODEL = process.env.CHAT_MODEL ?? "mlx-community/Qwen4-35B-A3B-4bit";
const MAX_REWRITES = 2;       // the cap: a loop with no cap is a bug
const MIN_MEANING = 0.74;     // below this, the closest chunk is not close enough to trust (tuned on the toy corpus; yours needs its own number)

// The shared state. `trace` is added to, never replaced. (A node may not share a name with a state field: that is why the node is write_answer.)
const S = Annotation.Root({
  session: Annotation(),                       // who is asking: this practice, this patient
  question: Annotation(),
  query: Annotation(),                         // what we search with. Starts as the question; rewrite changes it.
  retrieved: Annotation(),                     // chunks the search returned this round: { chunkId, text, how }
  verdict: Annotation(),                       // "good" | "weak"
  rewrites: Annotation({ reducer: (a, b) => a + b, default: () => 0 }),
  answer: Annotation(),
  cited: Annotation(),
  trace: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
});

async function chat(prompt) {
  try {
    const r = await fetch(CHAT_URL, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: CHAT_MODEL, messages: [{ role: "user", content: prompt }], max_tokens: 200, temperature: 0, chat_template_kwargs: { enable_thinking: false } }), signal: AbortSignal.timeout(60000) });
    if (!r.ok) return null;
    const text = (await r.json()).choices?.[0]?.message?.content ?? "";
    return text.replace(/<think>[\s\S]*?<\/think>/g, "").trim() || null;
  } catch { return null; }
}

// RETRIEVE: filter first (the session decides what is visible), then two searches, kept apart so grade can see both.
const retrieve = async (s) => {
  const pool = chartPool(s.session);
  const kw = bm25(pool, s.query).filter((r) => r.score > 0).slice(0, 3);
  const sem = (await semantic(pool, s.query)).slice(0, 3);
  const seen = new Map();
  for (const r of kw) seen.set(r.chunk.chunkId, { chunk: r.chunk, how: `keyword ${r.score.toFixed(2)}` });
  for (const r of sem) seen.set(r.chunk.chunkId, { chunk: r.chunk, how: `${seen.has(r.chunk.chunkId) ? seen.get(r.chunk.chunkId).how + " + " : ""}meaning ${r.score.toFixed(2)}`, meaning: r.score });
  const retrieved = [...seen.values()].map((x) => ({ chunkId: x.chunk.chunkId, text: x.chunk.text, how: x.how, meaning: x.meaning ?? 0, keyword: x.how.startsWith("keyword") }));
  return { retrieved, trace: [`retrieve "${s.query}" → ${retrieved.map((r) => `${short(r.chunkId)} (${r.how})`).join(", ") || "nothing"}`] };
};

// GRADE: plain code, no model. Is anything good enough to answer from? (A model can grade too; code is cheaper and testable.)
const grade = (s) => {
  const good = s.retrieved.some((r) => r.keyword || r.meaning >= MIN_MEANING);
  return { verdict: good ? "good" : "weak", trace: [`grade → ${good ? "good" : "weak"} (needs a keyword hit or meaning ≥ ${MIN_MEANING})`] };
};
const afterGrade = (s) => (s.verdict === "good" ? "write_answer" : s.rewrites < MAX_REWRITES ? "rewrite" : "abstain");

// REWRITE: say the question the way the documents would. Counts toward the cap.
const SYNONYMS = { renal: "kidney", impairment: "function lower", weakly: "ejection fraction", pumping: "", heart: "cardiac" };
const rewrite = async (s) => {
  const fromModel = await chat(`Rewrite this search query using the plain words a clinic note would use. Reply with the query only, no quotes.\nQuery: ${s.query}`);
  const query = fromModel ?? s.query.split(/\s+/).map((w) => SYNONYMS[w.toLowerCase()] ?? w).filter(Boolean).join(" ");
  return { query, rewrites: 1, trace: [`rewrite (${fromModel ? "model" : "word list"}) → "${query}"`] };
};

// ANSWER: only from what was retrieved, naming the chunk IDs it used.
const answer = async (s) => {
  const ids = s.retrieved.map((r) => r.chunkId);
  const ctx = s.retrieved.map((r) => `[${r.chunkId}] ${r.text}`).join("\n");
  const fromModel = await chat(`Answer the question using ONLY the passages. End each claim with the passage ID in square brackets. If the passages do not answer it, say so.\n\nPassages:\n${ctx}\n\nQuestion: ${s.question}`);
  const text = fromModel ?? `${s.retrieved[0].text} [${ids[0]}]`;
  return { answer: text, trace: [`write_answer (${fromModel ? "model" : "first passage quoted"})`] };
};

// CHECK: every ID the answer cites must be one this run actually retrieved. Same rule as CITATION_NOT_RETRIEVED in the Wrenfield lesson.
const checkCitations = (s) => {
  const cited = [...s.answer.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
  const bad = cited.filter((id) => !s.retrieved.some((r) => r.chunkId === id));
  return { cited, trace: [bad.length ? `check_citations → CITATION_NOT_RETRIEVED ${bad.join(", ")}` : `check_citations → ok (${cited.length} cited, all retrieved)`] };
};

const abstain = (s) => ({ answer: "I could not find this in the chart. Nothing was retrieved that was close enough.", cited: [], trace: ["abstain (retry budget used)"] });

export const graph = new StateGraph(S)
  .addNode("retrieve", retrieve).addNode("grade", grade).addNode("rewrite", rewrite)
  .addNode("write_answer", answer).addNode("check_citations", checkCitations).addNode("abstain", abstain)
  .addEdge(START, "retrieve").addEdge("retrieve", "grade")
  .addConditionalEdges("grade", afterGrade, ["write_answer", "rewrite", "abstain"])
  .addEdge("rewrite", "retrieve")
  .addEdge("write_answer", "check_citations").addEdge("check_citations", END).addEdge("abstain", END)
  .compile();

if (process.argv[1].endsWith("corrective.mjs")) {
  const question = process.argv[2] ?? "reduced glomerular filtration";
  const patient = process.argv[3] ?? "pt-1002";
  const out = await graph.invoke({ session: { tenantId: "t-jvfm", patientId: patient }, question, query: question });
  console.log(`QUESTION: ${question}   (patient ${patient})\n`);
  out.trace.forEach((t, i) => console.log(`${String(i + 1).padStart(2)}. ${t}`));
  console.log(`\nANSWER: ${out.answer}\nCITED: ${out.cited.map(short).join(", ") || "none"}`);
}
