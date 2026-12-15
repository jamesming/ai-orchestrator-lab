// The workflows a worker can run. Adding one is: a graph file, a tool server and a policy file, and one line here.
// The queue, the workers, the gateway checks and the audit chain are shared and are not changed.
import type { BaseCheckpointSaver } from "@langchain/langgraph";
import { buildGraph } from "./graph.js";

export const WORKFLOWS: Record<string, (checkpointer?: BaseCheckpointSaver) => any> = { remediation: buildGraph };
export const registerWorkflow = (name: string, build: (checkpointer?: BaseCheckpointSaver) => any) => { WORKFLOWS[name] = build; };
