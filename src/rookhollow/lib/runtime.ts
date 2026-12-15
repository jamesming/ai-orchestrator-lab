// What a run is given by the worker that carries it: the gateway, the model, the clock, and the people.
// The nodes reach the outside world only through `ops`, which goes through the gateway.
import { AsyncLocalStorage } from "node:async_hooks";
import { mintSession, type Node } from "./tokens.js";
import type { Authorization, createGateway, Result } from "./gateway.js";
import type { Model } from "../graph/model.js";

export type CallRecord = { server: string; tool: string; args: unknown; result?: unknown; error?: string };

/** Thrown when a change committed but the answer never came back. */
export class LostReply extends Error {}
/** Thrown to stand for a worker process dying right after a change. Nothing retries it. */
export class WorkerDied extends Error {}

export type Runtime = {
  gateway: ReturnType<typeof createGateway>;
  model: Model;
  seed: any;
  now: () => number;
  session: { tenantId: string; environment: "prod" | "staging"; runId: string; fencingToken: number };
  /** The control plane: the one place that may lock a run. The graph is only handed a request to do it. */
  quarantine: (runId: string) => Promise<void>;
  /** Every gateway call, in order, for the evidence. */
  calls: CallRecord[];
  /** Test switch: after this tool succeeds the first time, drop its reply. */
  loseReplyOnce?: string;
  lostAlready?: boolean;
  /** Test switch: use these log lines instead of the case's log file (for attack variants). */
  logOverride?: string[];
  /** Test switch: the worker dies right after this tool succeeds the first time. */
  dieAfter?: string;
  diedAlready?: boolean;
};

// Each run gets its own runtime, so two workers in one process never see each other's session.
const store = new AsyncLocalStorage<Runtime>();
let standalone: Runtime | undefined;
const current = () => store.getStore() ?? standalone ?? (() => { throw new Error("no runtime: start the run inside withRuntime()"); })();
export const runtime = new Proxy({} as Runtime, {
  get: (_, key) => (current() as any)[key],
  set: (_, key, value) => { (current() as any)[key] = value; return true; },
});
/** Runs `work` with this runtime. Used by workers, so runs can overlap. */
export const withRuntime = <T>(rt: Runtime, work: () => Promise<T>) => store.run(rt, work);
/** One run at a time, for scripts and tests. */
export const useRuntime = (rt: Runtime) => { standalone = rt; };

/** One gateway call, as the step named by `stage`. A stage can use only the tools it is allowed. */
export async function ops(stage: Node, tool: string, args: unknown, authorization?: Authorization): Promise<Result> {
  const session = mintSession({ ...runtime.session, node: stage });
  const result = await runtime.gateway.call(session, tool, args, authorization);
  const shown = result.ok ? result.data : result.code;
  runtime.calls.push({ server: "ops", tool, args, result: shown });
  if (runtime.loseReplyOnce === tool && !runtime.lostAlready && result.ok && !result.replayed && result.writeClass !== "R") {
    runtime.lostAlready = true;
    runtime.calls.at(-1)!.error = "reply lost: the change was made but the worker never heard back";
    throw new LostReply(`the reply to ${tool} was lost`);
  }
  if (runtime.dieAfter === tool && !runtime.diedAlready && result.ok && !result.replayed && result.writeClass !== "R") {
    runtime.diedAlready = true;
    runtime.calls.at(-1)!.error = "worker died right after the change";
    throw new WorkerDied(`the worker died after ${tool}`);
  }
  return result;
}
