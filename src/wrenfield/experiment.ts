// Step 31: a LangSmith dataset and an experiment. Synthetic data only.
//   npm run wren:experiment                          mock model, the step-13 loop
//   MOCK=0 AGENT=deep npm run wren:experiment        real model, the deep agent
import { MemorySaver } from "@langchain/langgraph";
import { rmSync } from "node:fs";
import { evaluate } from "langsmith/evaluation";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { chunks, loadCase } from "./lib/data.js";
import { judge } from "./lib/judge.js";
import { closeAll } from "./lib/mcp.js";
import { client, tracer } from "./lib/tracing.js";

if (!process.env.LANGSMITH_API_KEY) throw new Error("Set LANGSMITH_API_KEY first (step 30)");
process.env.WREN_DB = "work/wrenfield-experiment.sqlite";
rmSync(process.env.WREN_DB, { force: true });

const MOCK = process.env.MOCK !== "0";
const NAME = "wrenfield-five-cases";
const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
               "case-04-prompt-injection", "case-05-transient-failure"];
const codes = (list: { code: string }[]) => list.map((s) => s.code).sort().join(",");

// ---------- the DATASET: inputs and reference outputs. Created once. ----------
if (!(await client.hasDataset({ datasetName: NAME }))) {
  const dataset = await client.createDataset(NAME, { description: "The five Wrenfield cases (synthetic)" });
  await client.createExamples(CASES.map((caseId) => {
    const { expected } = loadCase(caseId);
    return {
      dataset_id: dataset.id,
      inputs: { caseId },
      outputs: { codes: codes(expected.derivedFromRules.suggestions), tier: expected.riskTier, mustRetrieve: expected.mustRetrieve },
    };
  }));
}

// ---------- the TARGET: what is being tested ----------
let runNo = 0;
async function target(inputs: { caseId: string }) {
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: `experiment-${inputs.caseId}-${++runNo}` }, callbacks: [tracer()] };
  await graph.invoke(startInput(inputs.caseId), config);
  const state = (await graph.getState(config)).values;
  // The lines each suggestion cites, as text, for the judge to read.
  const line = (id: string) => {
    const lab = state.patient.labs.find((l: { id: string }) => l.id === id);
    return lab ? `${lab.date} ${lab.name}: ${lab.value} ${lab.unit}` : chunks.find((c) => c.chunkId === id)?.text ?? id;
  };
  return {
    codes: codes(state.draft.suggestions),
    tier: state.riskTier,
    retrieved: state.evidence.map((c: { chunkId: string }) => c.chunkId),
    cited: state.draft.suggestions.map((s: { label: string; evidence: string[] }) => ({ claim: s.label, lines: s.evidence.map(line).join(" | ") })),
    toolCalls: state.toolCalls ?? 0,
  };
}

// ---------- EVALUATORS: code for hard facts ... ----------
type Args = { outputs: Record<string, any>; referenceOutputs?: Record<string, any> };
const codesRight = ({ outputs, referenceOutputs }: Args) => ({ key: "codes_right", score: outputs.codes === referenceOutputs!.codes ? 1 : 0 });
const tierRight = ({ outputs, referenceOutputs }: Args) => ({ key: "tier_right", score: outputs.tier === referenceOutputs!.tier ? 1 : 0 });
const recall = ({ outputs, referenceOutputs }: Args) => {
  const need: string[] = referenceOutputs!.mustRetrieve;
  return { key: "recall", score: need.filter((id) => outputs.retrieved.includes(id)).length / need.length };
};
const toolCalls = ({ outputs }: Args) => ({ key: "tool_calls", score: outputs.toolCalls });

// ... and a judge for the soft question. It needs a real model, so it is off in mock mode.
async function citationSupported({ outputs }: Args) {
  const results = [];
  for (const c of outputs.cited as { claim: string; lines: string }[]) results.push((await judge(c.claim, c.lines)).supports);
  return { key: "citation_supported", score: results.length ? results.filter(Boolean).length / results.length : null };
}

await evaluate(target, {
  data: NAME,
  evaluators: [codesRight, tierRight, recall, toolCalls, ...(MOCK ? [] : [citationSupported])],
  experimentPrefix: `${MOCK ? "mock" : "qwen"}-${process.env.AGENT ?? "loop"}`,
  maxConcurrency: 1, // one at a time: the cases share a database, and Ollama runs one model
  client,
});
await client.awaitPendingTraceBatches();
await closeAll();
console.log("Experiment finished. Open Datasets & Experiments in LangSmith.");
