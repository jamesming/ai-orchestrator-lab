# Expected outputs (golden)

These are what a **correct** agent run should produce for each case. They are rendered by `scripts/assets/build_outputs.py` from each case's `expected` block, the approved template, and the contract index. They are not agent output. Compare your agent's artifacts with these.

## Reading `tool-calls.jsonl`

Rows whose `tool` is a real MCP tool (`rights.*`, `deals.*`, `comms.*`) are the calls to compare with a real run. Rows named `llm.*`, `deterministic.*`, `INTERRUPT` and `WORKER_CRASH` are annotations that show where the graph was; filter them out before diffing. The build asserts that the MCP rows match each case's `toolCalls`, `writesBeforeInterrupt`, or (case 5) `rawToolCalls`, `replayedResponses` and `checkpointResume`.
