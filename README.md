# AI Orchestrator Lab

Learning log and experiments in agent orchestration: **LangGraph** graphs,
**MCP** (Model Context Protocol) tool servers, and human-in-the-loop approval.
Built in TypeScript and Python. Models run locally through Ollama by default.

## Run

Requires Node 20+, [uv](https://docs.astral.sh/uv/), and Ollama running locally.

```bash
npm install
npm run hello                  # TypeScript

cd python && uv run hello.py   # Python
```

Use a different model with `OLLAMA_MODEL=<name>`.

## Progress

- [x] Day 1: project setup, LangGraph + MCP SDKs installed, first model call (TS + Python)
- [ ] Day 2: first graph (2 nodes, 1 edge)
- [ ] Day 3: conditional routing and retry loop
- [ ] Day 4: checkpointing and `interrupt()` human approval
- [ ] Day 5: first MCP server
- [ ] Day 6: LangGraph agent calling an MCP tool
