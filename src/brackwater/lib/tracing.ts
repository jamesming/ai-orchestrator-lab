// Step 19: one place that decides what leaves this computer for LangSmith.
import { LangChainTracer } from "@langchain/core/tracers/tracer_langchain";
import { Client } from "langsmith";
import { createAnonymizer } from "langsmith/anonymizer";

// DEFAULT DENY: every piece of text is hidden unless its field is on this list. Traces record the
// whole state, so names turn up in emails, attachments, log lines and packets, not just one field.
const KEEP = new Set(["caseId", "case_id", "thread_id", "status", "riskTier", "tierReasons", "decision", "code", "role"]);
const fieldOf = (path: string) => path.split(/[.\[\]]+/).filter((part) => part && !/^\d+$/.test(part)).at(-1) ?? "";
const scrub = createAnonymizer({
  maskNodes: (nodes) => nodes.map((n) => (KEEP.has(fieldOf(n.path)) ? n : { ...n, value: "[hidden]" })),
}, { maxDepth: 30 });

// Automatic tracing would use its own client, with no scrubbing. So it must stay off.
if (process.env.LANGSMITH_TRACING === "true") throw new Error("Unset LANGSMITH_TRACING: these scripts trace through their own scrubbed client");

// TRACE_ALL=1 sends everything. For this folder's made-up data only.
export const client = new Client(process.env.TRACE_ALL ? {} : { anonymizer: scrub });
export const project = process.env.LANGSMITH_PROJECT ?? "brackwater";
export const tracer = () => new LangChainTracer({ client, projectName: project });
