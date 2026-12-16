// Steps 18-22. Run with the others: npm run test:wren
import { rmSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Command, MemorySaver, type StateSnapshot } from "@langchain/langgraph";
import { buildGraph } from "../graph.js";
import { startInput } from "../lib/resolve.js";
import { closeAll } from "../lib/mcp.js";
import { FileStore } from "../lib/store.js";

const DB = "work/wrenfield-part2.sqlite";
const MEMORY = "work/wrenfield-part2-memory.json";
process.env.WREN_DB = DB;
beforeAll(() => { rmSync(DB, { force: true }); rmSync(MEMORY, { force: true }); });
afterAll(closeAll);

const thread = (id: string) => ({ configurable: { thread_id: id } });
const packet = async (graph: ReturnType<typeof buildGraph>, config: ReturnType<typeof thread>) =>
  (await graph.getState(config)).tasks.flatMap((t) => t.interrupts)[0].value as { previouslyRejected?: string[] };

it("searches run as separate tasks in the same step", async () => {
  const graph = buildGraph(new MemorySaver());
  const config = thread("fan-out");
  await graph.invoke(startInput("case-02-self-correction"), config);
  const steps: StateSnapshot[] = [];
  for await (const s of graph.getStateHistory(config)) steps.push(s);
  expect(steps.find((s) => s.next[0] === "retrieve_evidence")!.next.length).toBeGreaterThan(1);
}, 60_000);

it("a rejection is remembered for that patient and no other", async () => {
  const graph = buildGraph(new MemorySaver(), await FileStore.open(MEMORY));
  await graph.invoke(startInput("case-03-hitl-escalation"), thread("visit-1"));
  await graph.invoke(new Command({ resume: { decision: "reject", by: "c-jvfm-01", reason: "test" } }), thread("visit-1"));

  const later = buildGraph(new MemorySaver(), await FileStore.open(MEMORY)); // as if the program restarted
  await later.invoke(startInput("case-03-hitl-escalation"), thread("visit-2"));
  expect((await packet(later, thread("visit-2"))).previouslyRejected).toHaveLength(1);
  await later.invoke(startInput("case-02-self-correction"), thread("someone-else"));
  expect((await packet(later, thread("someone-else"))).previouslyRejected).toBeUndefined();
}, 60_000);
