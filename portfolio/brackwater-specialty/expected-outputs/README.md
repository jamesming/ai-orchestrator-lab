# Expected outputs (golden)

What a **correct** agent run should produce for each case, rendered by `scripts/assets/build_outputs.py` from each `case.json`. This is not agent output. Compare your agent's artifacts with these.

## Reading `tool-calls.jsonl`

Rows whose `writeClass` is `R`, `W1`, `W2` or `W3` are Model Context Protocol (MCP) tool calls: compare those with a real run. Rows with `-` (`llm.*`, `deterministic.*`, `INTERRUPT`, `HUMAN_DECISION`, `WORKER_CRASH`) only show where the graph was; filter them out before diffing. The build asserts that the write calls match `toolCalls` (cases 1 and 2), `writesBeforeInterrupt` (cases 3 and 4), `rawToolCalls` and `replayedResponses` (case 5) and the approve and reject scenarios (case 3).
