// Records case 3 for the review screen: runs the real Wrenfield graph once per path through the screen and saves what it did.
// Run from the repo root: npx tsx portfolio/walkthrough/capture/review.ts
import { Command, MemorySaver } from "@langchain/langgraph";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DB = join(tmpdir(), "wrenfield-review-capture.sqlite");
process.env.WREN_DB = DB; // its own database, so recording never touches yours
const { buildGraph } = await import("../../../src/wrenfield/graph.js");
const { startInput } = await import("../../../src/wrenfield/lib/resolve.js");
const { reviewHash, signApproval } = await import("../../../src/wrenfield/lib/token.js");
const { narrow } = await import("../../../src/wrenfield/lib/items.js");
const { closeAll } = await import("../../../src/wrenfield/lib/mcp.js");

async function start(name: string) {
  await closeAll();
  rmSync(DB, { force: true }); // every path starts from an empty chart database
  const graph = buildGraph(new MemorySaver());
  const config = { configurable: { thread_id: name } };
  // Every run goes through stream(), which says which node just finished: that is the trace the screen lights up.
  let nodes: string[] = [];
  const play = async (input: unknown) => {
    nodes = [];
    for await (const update of await graph.stream(input as any, { ...config, streamMode: "updates" })) nodes.push(...Object.keys(update));
  };
  await play(startInput("case-03-hitl-escalation"));
  const look = async () => {
    const snap = await graph.getState(config);
    return { nodes, packet: snap.tasks.flatMap((t) => t.interrupts)[0]?.value ?? null, state: snap.values };
  };
  const answer = async (decision: "approve" | "edit" | "reject", by: string, edit?: unknown, accept?: string[]) => {
    const { packet, state } = await look();
    const p = packet as { reviewId: string; packetHash: string };
    const exp = Date.now() + 60_000;
    // The approval service signs what the person was shown: the whole packet, or just the items they kept.
    const hash = accept ? reviewHash(narrow(state.draft, accept)) : p.packetHash;
    const token = signApproval({ tenantId: state.session.tenantId, approver: by, reviewId: p.reviewId, hash, exp });
    await play(new Command({ resume: { decision, by, edit, accept, exp, token } }));
    return look();
  };
  return { look, answer };
}

let run = await start("probe");
const waiting = await run.look();
const [clinician, reviewer] = (waiting.packet as { approversRequired: string[] }).approversRequired;
const ids = (waiting.packet as { items: { id: string }[] }).items.map((i) => i.id);

// Every choice the doctor can make about which items to keep, then what the coding reviewer does next.
const choices: Record<string, unknown> = {};
for (const keep of [ids, ...ids.map((id) => [id])]) {
  const accept = keep.length === ids.length ? undefined : keep;
  run = await start("keep-" + keep.join("-"));
  const afterDoctor = await run.answer("approve", clinician, undefined, accept);
  const approved = await run.answer("approve", reviewer);
  run = await start("rejectby-" + keep.join("-"));
  await run.answer("approve", clinician, undefined, accept);
  const rejectedByReviewer = await run.answer("reject", reviewer);
  choices[keep.join("|")] = { afterDoctor, approved, rejectedByReviewer };
}

run = await start("reject");
const rejected = await run.answer("reject", clinician);

run = await start("edit");
const before = (await run.look()).state;
const note = before.evidence.find((c: { chunkId: string; text: string }) => /no breathing test/i.test(c.text));
if (!note) throw new Error("the run did not retrieve the inhaler note");
const edited = await run.answer("edit", clinician, {
  ...before.draft,
  suggestions: [...before.draft.suggestions, { action: "add", code: "J44.9", label: "COPD, unspecified", evidence: [note.chunkId] }],
});

await closeAll();
rmSync(DB, { force: true });
const shape = (await buildGraph().getGraphAsync()).toJSON() as { nodes: { id: string }[]; edges: { source: string; target: string; conditional?: boolean }[] };
const graph = { nodes: shape.nodes.map((n) => n.id), edges: shape.edges.map((e) => ({ from: e.source, to: e.target, conditional: !!e.conditional })) };
const paths = { graph, waiting, rejected, edited, choices };
const show = (k: string, v: any) => console.log(k.padEnd(34), v.state.status, "|", (v.state.log ?? []).slice(-2).join("  //  "), "|", JSON.stringify(v.packet?.items?.map((i: any) => i.id) ?? ""), JSON.stringify(v.packet?.violations ?? ""));
for (const [k, v] of Object.entries({ waiting, rejected, edited })) show(k, v);
for (const [k, c] of Object.entries(choices as Record<string, any>)) for (const [step, v] of Object.entries(c)) show(`${k.replace(/Spirometry.*/, "Spiro…")} / ${step}`, v);
const out = "portfolio/walkthrough/src/wrenfield-review";
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/recording.generated.json`, JSON.stringify(paths, null, 2));
