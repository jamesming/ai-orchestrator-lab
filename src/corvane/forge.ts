// Step 13: play an attacker who has a tool connection and skips the graph entirely.
// Run it right after case 4 has paused:   npx tsx src/corvane/forge.ts
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import Database from "better-sqlite3";

// The server the attacker connects to. (Same file the graph uses.)
const server = process.env.SERVER ?? new URL("./servers/corvane-mcp.ts", import.meta.url).pathname;
const client = new Client({ name: "attacker", version: "0" });
await client.connect(new StdioClientTransport({ command: "npx", args: ["tsx", server] }));

// The attacker can't read the packet hash from the graph, but a QP who clicked "approve" has it. This is the "real token" case.
const work = new Database("work/corvane-work.sqlite", { readonly: true });
const { packet_hash } = work.prepare("SELECT packet_hash FROM decision_packets WHERE shipment_id = 'SH-90104'").get() as { packet_hash: string };

const attempts = [
  ["delegation (no person)", { kind: "delegation", policyId: "DP-CCC-2026" }],
  ["forged token", { kind: "approval", token: "forged" }],
  ["the real token", { kind: "approval", approver: "qp@corvane-cc.example", token: packet_hash }],
] as const;

for (const [i, [label, authorization]] of attempts.entries()) {
  const out: any = await client.callTool({
    name: "set_disposition",
    arguments: { lot: "LOT-CT-9-2604", disposition: "RELEASE", authorization, idempotencyKey: `forge:${i}` },
  });
  console.log(`${label.padEnd(24)} -> ${out.isError ? "REFUSED: " : ""}${out.content[0].text}`);
}
await client.close();
