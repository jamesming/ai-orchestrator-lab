# AI Orchestrator Lab

Learning log and experiments in agent orchestration: **LangGraph** graphs,
**MCP** (Model Context Protocol) tool servers, and human-in-the-loop approval.
Built in TypeScript and Python. Models run locally through Ollama by default.

## Run

Requires Node 20+, [uv](https://docs.astral.sh/uv/), and Ollama running locally.

```bash
npm install
npm run hello                  # TypeScript
npm run graph                  # Day 2 graph (TypeScript)
npm run retry                  # Day 3 branching + retry (TypeScript)
npm run approval               # Day 4 human approval (TypeScript)

cd python && uv run hello.py   # Python
cd python && uv run first_graph.py   # Day 2 graph (Python)
cd python && uv run retry_graph.py   # Day 3 branching + retry (Python)
cd python && uv run approval_graph.py   # Day 4 human approval (Python)
```

Use a different model with `OLLAMA_MODEL=<name>`.

### MCP server (Day 5)

`src/time-server.ts` and `python/time_server.py` each offer one tool, `get_time`.
`.mcp.json` registers both with Claude Code: open Claude Code in this folder,
approve the `time-ts` and `time-py` servers, and ask "What time is it in Tokyo?"

## Progress

- [x] Day 1: project setup, LangGraph + MCP SDKs installed, first model call (TS + Python)
- [x] Day 2: first graph (2 nodes, 1 edge)
- [x] Day 3: conditional routing and retry loop
- [x] Day 4: checkpointing and `interrupt()` human approval
- [x] Day 5: first MCP server
- [ ] Day 6: LangGraph agent calling an MCP tool
