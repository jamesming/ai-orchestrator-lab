// Wires a queue, a gateway, a model and a clock together. The tests, the demo and the control panel all start from here.
import { MemorySaver } from "@langchain/langgraph";
import { loadSeed } from "../lib/data.js";
import { adminClient, adminPool, resetDatabase } from "../lib/db.js";
import { createGateway } from "../lib/gateway.js";
import { createQueue } from "../lib/queue.js";
import { storedModel, type Model } from "./model.js";
import type { Platform } from "./worker.js";

export async function startPlatform(options: { model?: Model; reset?: boolean } = {}) {
  const seed = loadSeed();
  if (options.reset !== false) await resetDatabase(seed);
  const clock = { ms: Date.parse(seed.asOf) };
  const pool = adminPool();
  const gateway = createGateway({ now: () => clock.ms });
  const platform: Platform = {
    queue: createQueue(pool), gateway, model: options.model ?? storedModel, seed, now: () => clock.ms, checkpointer: new MemorySaver(),
    quarantine: async (runId) => {
      const db = await adminClient();
      await db.query("SET search_path = rook");
      await db.query("UPDATE runs SET quarantined = true WHERE run_id = $1", [runId]);
      await db.end();
    },
  };
  return { platform, clock, pool, close: async () => { await gateway.close(); await pool.end(); } };
}
