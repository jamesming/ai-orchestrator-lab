// Step 30: one place that decides what leaves this computer for LangSmith.
import { LangChainTracer } from "@langchain/core/tracers/tracer_langchain";
import { Client } from "langsmith";
import { createAnonymizer } from "langsmith/anonymizer";

// Traces record the whole STATE, not just the prompts, so the patient's name and birth date would
// travel even though no prompt contains them. Outside letters repeat both in their free text.
const PRIVATE = /(^|\.)(patient\.(name|dob)|inbound\.text)$/;
const scrub = createAnonymizer({
  maskNodes: (nodes) => nodes.map((n) => (PRIVATE.test(n.path) ? { ...n, value: "[removed]" } : n)),
}, { maxDepth: 20 });

// Automatic tracing would use its own client, with no scrubbing. So it must stay off.
if (process.env.LANGSMITH_TRACING === "true") throw new Error("Unset LANGSMITH_TRACING: these scripts trace through their own scrubbed client");

export const client = new Client({ anonymizer: scrub });
export const project = process.env.LANGSMITH_PROJECT ?? "wrenfield";
export const tracer = () => new LangChainTracer({ client, projectName: project });
