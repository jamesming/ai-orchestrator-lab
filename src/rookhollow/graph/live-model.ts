// The real model, behind the same interface as the stored one, plus a small router.
// The router tries providers in order. If one fails (down, slow, or a reply that does not fit the schema), it tries the next
// and says which one answered, so the switch is recorded.  MOCK=0 turns it on; the tests never need it.
import { ChatOllama } from "@langchain/ollama";
import { z } from "zod";
import type { Model } from "./model.js";
import { DescribeSchema, PlanSchema, TurnSchema, describePrompt, investigatePrompt, planPrompt } from "./prompts.js";

export type Provider = { name: string; ask: (prompt: string, schema: z.ZodType) => Promise<unknown> };

export const ollama = (name: string): Provider => ({
  name,
  ask: async (prompt, schema) => {
    const chat = new ChatOllama({ model: name, baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434", temperature: 0, think: false, format: z.toJSONSchema(schema) as any });
    const reply = await Promise.race([
      chat.invoke(prompt),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${name} took longer than 120 seconds`)), 120_000)),
    ]);
    return JSON.parse(typeof reply.content === "string" ? reply.content : JSON.stringify(reply.content));
  },
});

export const defaultProviders = () => (process.env.ROOK_MODELS ?? "qwen4:35b-a3b,gemma4:12b").split(",").map((n) => ollama(n.trim()));

/** Ask each provider in turn. A reply that does not fit the schema counts as a failure. */
export async function route<T>(providers: Provider[], prompt: string, schema: z.ZodType<T>): Promise<{ value: T; via: string; skipped: string[] }> {
  const skipped: string[] = [];
  for (const p of providers) {
    try {
      return { value: schema.parse(await p.ask(prompt, schema)), via: p.name, skipped };
    } catch (e: any) {
      skipped.push(`${p.name}: ${String(e.message ?? e).split("\n")[0].slice(0, 80)}`);
    }
  }
  throw new Error(`every model failed (${skipped.join("; ")})`);
}

export function liveModel(providers: Provider[] = defaultProviders()): Model {
  return {
    async describe(input) {
      return (await route(providers, describePrompt(input), DescribeSchema)).value;
    },
    async investigate({ caseId, turn, seen }) {
      const { value, via, skipped } = await route(providers, investigatePrompt({ caseId, turn, seen }), TurnSchema);
      const via_ = skipped.length ? `${via} after ${skipped.length} failure(s)` : via;
      return "done" in value ? { done: value.done, via: via_ } : { tool: value.tool, args: { serviceId: value.serviceId }, via: via_ };
    },
    async plan({ findings, violations, serviceId, pods }) {
      const { value, via, skipped } = await route(providers, planPrompt({ findings, violations, serviceId, pods }), PlanSchema);
      return { actions: value.actions as any, via: skipped.length ? `${via} after ${skipped.length} failure(s)` : via };
    },
  };
}
