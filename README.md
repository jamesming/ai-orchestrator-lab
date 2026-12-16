# AI Orchestrator Lab

Learning log and experiments in agent orchestration: **LangGraph** graphs,
**MCP** (Model Context Protocol) tool servers, and human-in-the-loop approval.
Built in TypeScript and Python. Models run locally through Ollama by default.

## What it does

1. A LangGraph agent (`src/agent-graph.ts`, `python/agent_graph.py`) answers questions with a local model through Ollama.
2. It gets its tools from an MCP server I wrote (`get_time`), started and discovered at runtime.
3. The graph loops: the model asks for a tool, the tool runs on the MCP server, the model reads the result.
4. Earlier graphs add branching, retry limits, and a human approval step that pauses with `interrupt()`.
5. Paused runs are saved with a SQLite checkpointer, so they resume after a restart.

## Run

Requires Node 20+, [uv](https://docs.astral.sh/uv/), and Ollama running locally.

```bash
npm install
npm run hello                  # TypeScript
npm run graph                  # Day 2 graph (TypeScript)
npm run retry                  # Day 3 branching + retry (TypeScript)
npm run approval               # Day 4 human approval (TypeScript)
npm run agent                  # Day 6 agent calling the MCP tool (TypeScript)

cd python && uv run hello.py   # Python
cd python && uv run first_graph.py   # Day 2 graph (Python)
cd python && uv run retry_graph.py   # Day 3 branching + retry (Python)
cd python && uv run approval_graph.py   # Day 4 human approval (Python)
cd python && uv run agent_graph.py      # Day 6 agent calling the MCP tool (Python)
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
- [x] Day 6: LangGraph agent calling an MCP tool
