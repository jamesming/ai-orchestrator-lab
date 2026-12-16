// Step 14: the real model (Qwen on Ollama). Same job as the mocks, same checks afterwards.
// The prompts hold only what this task needs: no patient name, no date of birth ("minimum necessary").
import { ChatOllama } from "@langchain/ollama";
import { z } from "zod";
import { DraftSchema } from "./schema.js";
import { TOOLS } from "./tools.js";
import type { S, ToolCall } from "../state.js";

export const settings = {
  model: process.env.OLLAMA_MODEL ?? "qwen4:35b-a3b",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  temperature: 0,
  think: false,
};

export const facts = (state: S) => [
  `PROBLEM LIST: ${state.patient.problems.map((p) => `${p.code} ${p.label}`).join("; ")}`,
  `MEDICATIONS: ${state.patient.meds.join("; ")}`,
  `LABS:\n${state.patient.labs.map((l) => `  [${l.id}] ${l.date} ${l.name} ${l.value} ${l.unit}`).join("\n")}`,
  `EVIDENCE:\n${state.evidence.map((c) => `  [${c.chunkId}] ${c.date} ${c.text}`).join("\n")}`,
].join("\n");

export async function askDraft(state: S): Promise<unknown> {
  // `format` makes Ollama produce JSON in this shape. We still check it with zod afterwards.
  const model = new ChatOllama({ ...settings, format: z.toJSONSchema(DraftSchema) });
  const previous = state.violations?.length ? `\nYOUR LAST DRAFT FAILED THESE CHECKS, fix them: ${JSON.stringify(state.violations)}` : "";
  const reply = await model.invoke(
    "You draft a chronic condition review for a clinician. Reply with JSON only.\n" +
    "suggestions: ONLY the changes listed in RULE FINDINGS, with the same code, action and replaces.\n" +
    "evidence: IDs in square brackets from LABS or from patient lines in EVIDENCE. Never cite a guideline: it is not about this patient.\n" +
    "orders: the overdue labs, plus any test an abstention says to order (loinc null if you don't have one).\n" +
    "abstentions: copy them from RULE FINDINGS.\n\n" +
    `RULE FINDINGS: ${JSON.stringify(state.findings)}\n${facts(state)}${previous}`,
  );
  try { return JSON.parse(String(reply.content)); } catch { return reply.content; }
}

// Tool names sent to the model can't contain dots, so map them back afterwards.
const short = (name: string) => name.split(".")[1];

export async function askTool(state: S, only = ""): Promise<ToolCall | null> {
  const allowed = Object.entries(TOOLS).filter(([name]) => name.startsWith(only)); // step 22
  const model = new ChatOllama(settings).bindTools(allowed.map(([name, t]) => ({
    type: "function" as const,
    function: { name: short(name), description: t.description, parameters: z.toJSONSchema(t.schema) as Record<string, unknown> },
  })));
  const reply = await model.invoke(
    "You are gathering chart evidence for a chronic condition review. If the EVIDENCE below is enough, " +
    "answer DONE without calling a tool. Otherwise call ONE tool.\n\n" +
    `RULE FINDINGS: ${JSON.stringify(state.findings)}\n${facts(state)}\n\n` +
    `ALREADY CALLED: ${state.log.filter((l) => l.startsWith("run_tool")).join(" | ") || "nothing"}`,
  );
  const call = reply.tool_calls?.[0];
  if (!call) return null;
  const name = Object.keys(TOOLS).find((n) => short(n) === call.name) ?? call.name;
  return { tool: name, args: call.args };
}

// Step 22: the real supervisor. It may only answer with one of three words.
const Route = z.strictObject({ next: z.enum(["chart_agent", "guideline_agent", "done"]) });

export async function askSupervisor(state: S) {
  const model = new ChatOllama({ ...settings, format: z.toJSONSchema(Route) });
  const reply = await model.invoke(
    "You direct a chronic condition review. chart_agent reads this patient's notes. guideline_agent reads coding " +
    "guidelines. Answer done if the EVIDENCE is enough, else name who should look next. Reply with JSON only.\n\n" +
    `RULE FINDINGS: ${JSON.stringify(state.findings)}\n${facts(state)}\n\n` +
    `ALREADY CALLED: ${state.log.filter((l) => l.startsWith("run_tool")).join(" | ") || "nothing"}`,
  );
  try {
    const { next } = Route.parse(JSON.parse(String(reply.content)));
    return next === "done" ? null : next;
  } catch { return null; } // a reply that doesn't fit means "stop", never "carry on"
}
