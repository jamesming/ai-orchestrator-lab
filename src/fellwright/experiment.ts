// Step 20: a LangSmith dataset and an experiment. Synthetic data only.
//   npm run fq:experiment            mock model
//   MOCK=0 npm run fq:experiment     real model, plus the judge on the assistant's notes
import { MemorySaver } from "@langchain/langgraph";
import { evaluate } from "langsmith/evaluation";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { brief } from "./lib/briefing.js";
import { loadCase } from "./lib/data.js";
import { judge } from "./lib/judge.js";
import { mcp } from "./lib/mcp.js";
import { client, tracer } from "./lib/tracing.js";
import { invoiceTotals } from "./lib/billing.js";

if (!process.env.LANGSMITH_API_KEY) throw new Error("Set LANGSMITH_API_KEY first (step 19)");
const MOCK = process.env.MOCK !== "0";
const NAME = "fellwright-five-cases";
const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];

// ---------- the DATASET: inputs and reference outputs, taken from each case.json. Created once. ----------
if (!(await client.hasDataset({ datasetName: NAME }))) {
  const dataset = await client.createDataset(NAME, { description: "The five Fellwright & Quist cases (synthetic)" });
  await client.createExamples(CASES.map((caseId) => {
    const expected = loadCase(caseId).caseJson.expected;
    return { dataset_id: dataset.id, inputs: { caseId }, outputs: { tier: expected.riskTier, paused: expected.interruptFired, invoice_total: expected.invoice.total } };
  }));
}

// ---------- the TARGET: what is being tested ----------
let runNo = 0;
async function target(inputs: { caseId: string }) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `experiment-${inputs.caseId}-${Date.now()}-${++runNo}` }, callbacks: [tracer()] };
  await graph.invoke(startInput(inputs.caseId), config);
  const snap = await graph.getState(config);
  const state = snap.values as any;
  const packet = snap.tasks.flatMap((t) => t.interrupts)[0]?.value;
  const note = packet && !MOCK ? await brief(state, packet) : undefined;
  return {
    tier: state.riskTier,
    paused: Boolean(packet),
    invoice_total: invoiceTotals(state.draft.lines, state.ocg).total / 100,
    note: note && { text: note.note, sources: note.sources.join("\n") },
  };
}

// ---------- EVALUATORS: code for hard facts ... ----------
type Args = { outputs: Record<string, any>; referenceOutputs?: Record<string, any> };
const same = (field: string) => ({ outputs, referenceOutputs }: Args) =>
  ({ key: `${field}_right`, score: outputs[field] === referenceOutputs![field] ? 1 : 0 });

// ... and a judge for the soft question. Only paused cases have a note.
async function noteSupported({ outputs }: Args) {
  const verdict = outputs.note ? await judge(outputs.note.text, outputs.note.sources) : null;
  return { key: "note_supported", score: verdict ? Number(verdict.supported) : null };
}

await evaluate(target, {
  data: NAME,
  evaluators: [same("tier"), same("paused"), same("invoice_total"), ...(MOCK ? [] : [noteSupported])],
  experimentPrefix: MOCK ? "mock" : "qwen",
  maxConcurrency: 1, // the cases share a database, and Ollama runs one model
  client,
});
await client.awaitPendingTraceBatches();
await mcp.close();
console.log("Experiment finished. Open Datasets & Experiments in LangSmith.");
