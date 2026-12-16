// Step 24: watch a review happen, the way a screen would receive it.
//   npm run wren:stream -- case-02-self-correction
//   MOCK=0 npm run wren:stream -- case-02-self-correction     (the model's words too)
import { MemorySaver } from "@langchain/langgraph";
import { rmSync } from "node:fs";
import { buildGraph } from "./graph.js";
import { startInput } from "./lib/resolve.js";
import { closeAll } from "./lib/mcp.js";

process.env.WREN_DB = "work/wrenfield-stream.sqlite";
rmSync(process.env.WREN_DB, { force: true });

const caseId = process.argv[2] ?? "case-02-self-correction";
const graph = buildGraph(new MemorySaver());
const show = (kind: string, text: string) => console.log(`${kind.padEnd(8)} ${text}`);

const stream = await graph.stream(startInput(caseId), {
  configurable: { thread_id: caseId },
  streamMode: ["updates", "custom", "messages"],
  subgraphs: true, // also send what happens inside "investigation"
});

let typing = false;
const endTyping = () => { if (typing) process.stdout.write("\n"); typing = false; };

for await (const [, mode, chunk] of stream) {
  if (mode === "messages") {
    // Words from the model, as they arrive. Only the drafter's: nothing here has been checked yet.
    const [message, info] = chunk as [{ content: unknown }, { langgraph_node?: string }];
    if (info.langgraph_node !== "draft_review" || !message.content) continue;
    if (!typing) process.stdout.write("UNCHECKED ");
    typing = true;
    process.stdout.write(String(message.content).replace(/\s+/g, " "));
    continue;
  }
  endTyping();
  if (mode === "custom") {
    show("status", (chunk as { status: string }).status);
    continue;
  }
  for (const [node, update] of Object.entries(chunk as Record<string, any>)) {
    // Rule findings first: plain code, no model, so they can be on screen almost at once.
    if (node === "rules_scan") {
      for (const s of update.findings.suggestions) show("finding", `${s.code} ${s.label} (from rules)`);
      for (const a of update.findings.abstentions) show("finding", `not suggested: ${a.condition} (${a.why})`);
    }
    if (node === "validate_review") {
      show("check", update.violations.length ? `draft refused: ${update.violations.map((v: { code: string }) => v.code).join(", ")}` : "draft passed");
    }
    if (node === "__interrupt__") show("ready", "the packet is waiting for a person");
  }
}
endTyping();
await closeAll();
