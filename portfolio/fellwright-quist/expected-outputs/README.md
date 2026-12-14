# Expected outputs (golden)

These are what a **correct** agent run should produce for each case. `scripts/assets/build_outputs.py` renders them from the SQLite systems of record, `rules.py` and each case's mock drafts; they are not agent output.

## Reading `tool-calls.jsonl`

The logs follow the full three-server graph in SPEC.md (billing-mcp, ebilling-mcp, comms-mcp). Rows whose `tool` is a real MCP tool (`billing.*`, `ebilling.*`, `comms.*`) are the calls to compare with a real run. Rows named `llm.*`, `deterministic.*`, `INTERRUPT`, `RESUME`, `STATUS` and `WORKER_CRASH` are annotations; filter them out before diffing. The build asserts the MCP rows match each case's `toolCalls`, `writesBeforeInterrupt`, the case 2 exhaustion variant, the case 3 resume scenarios and (case 5) `rawToolCalls`, `replayedResponses`, `idempotencyKeys`, `sideEffects` and `checkpointResume`.
