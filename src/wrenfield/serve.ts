// Step 29: the graph as the Agent Server loads it. No checkpointer and no store: the server brings its own.
import { buildGraph } from "./graph.js";

export const graph = buildGraph();
