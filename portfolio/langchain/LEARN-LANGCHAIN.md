# Learn LangChain first: seven small lessons

LangGraph decides **what runs next**. LangChain supplies **the things that run**: chat models, messages, prompts, parsers, structured output, tools and retrievers. Every LangGraph file you've written already imports from it (`@langchain/core`, `@langchain/ollama`). These lessons make those pieces visible one at a time, on real Larkmoor data, before you wrap them in a graph.

![LangChain first, then LangGraph](what-is-langchain.png)

Each lesson is one short file, in TypeScript and Python, with the same numbering. **Read the TypeScript first** and use the Python as a cross-check.

| # | Lesson | TypeScript (`src/langchain/`) | Python (`python/lc_lessons/`) | Idea |
|---|---|---|---|---|
| 1 | Model and messages | `01-model-and-messages.ts` | `01_model_and_messages.py` | A model takes messages and returns a message |
| 2 | Prompts and parsers | `02-prompts-and-parsers.ts` | `02_prompts_and_parsers.py` | Templates fill blanks; parsers clean replies |
| 3 | Structured output | `03-structured-output.ts` | `03_structured_output.py` | Get a typed object, not prose |
| 4 | Tools | `04-tools.ts` | `04_tools.py` | The model asks; your code runs the tool |
| 5 | Retriever | `05-retriever.ts` | `05_retriever.py` | Embeddings, nearest chunks |
| 6 | LCEL chains | `06-lcel-chains.ts` | `06_lcel_chains.py` | `a.pipe(b).pipe(c)`, and why a line isn't enough |
| 7 | Bridge to LangGraph | `07-bridge-to-langgraph.ts` | `07_bridge_to_langgraph.py` | Same task as chain, then as a graph node |

Shared setup (model, embeddings, the case-01 email) lives in `model.ts` / `model.py`.

## Setup

No new dependencies. Everything is already in `package.json` and `python/pyproject.toml`.

```bash
# TypeScript: from the project root
npx tsx src/langchain/01-model-and-messages.ts

# Python: from python/
uv run lc_lessons/01_model_and_messages.py
```

- **Model.** Same variable as your other days: `OLLAMA_MODEL` (default `qwen3.8:27b-mlx`). If that isn't pulled on your machine, run e.g. `OLLAMA_MODEL=gemma4:12b npx tsx ...`.
- **Lesson 5 only** needs an embedding model: `ollama pull nomic-embed-text` (or set `OLLAMA_EMBED_MODEL`).
- The data is read from `portfolio/larkmoor-pictures/fixtures/`, so the lessons use the same email and contracts as the Larkmoor guide.

## How to use each lesson (10–15 minutes)

1. Read the file top to bottom. Every line has a comment.
2. Run it and compare the output with **Expect** below.
3. Do the **Try it** comment at the bottom of the file. Break something on purpose and read the error.
4. Answer the **Check yourself** question out loud before moving on.

---

## 1. Model and messages

A conversation is an array of messages with roles: `SystemMessage` (rules), `HumanMessage` (the user), `AIMessage` (the model). `invoke()` returns an `AIMessage` with `.content` and token counts. `stream()` returns the same reply in pieces.

**Expect:** `AIMessage`, a one-sentence summary mentioning Nordhavn Play, SVOD and the Nordics, a token count, then the same text streamed.

**Check yourself:** the model has no memory between `invoke()` calls. How does a chatbot appear to remember? (You resend the whole message array.) That array is what LangGraph's `messages` state holds in Day 6.

## 2. Prompts and parsers

`ChatPromptTemplate` turns `{style}` and `{email}` into a list of messages. `StringOutputParser` turns the `AIMessage` into a plain string.

**Expect:** `1. prompt -> ChatPromptValue (2 messages)`, `2. model -> AIMessage`, `3. parser -> string` followed by bullets for territory and media.

**Check yourself:** what type goes into the model, and what type comes out? Each piece's output type must match the next piece's input type. Lesson 6 relies on this.

## 3. Structured output

`withStructuredOutput(schema)` (zod in TS, Pydantic in Python) makes the model return a validated object. This is Larkmoor's `extract` node.

**Expect:** an object with `licensee`, `territory: "Nordics"`, `media: "SVOD"`, `exclusive: false`, and `true` for the boolean check.

**Notice:** the dates may come back as `"2027"` and `"2028"` even though the schema says ISO `YYYY-MM-DD`. A schema guarantees the *shape*, not that the values are *right*. That is why Larkmoor has a validator node after extraction.

**Check yourself:** why is `exclusive: boolean` safer than asking for prose and searching for the word "exclusive"?

## 4. Tools

You describe a function (name, description, input schema). `bindTools` lets the model *request* a call. It does not run anything. You run the tool and send back a `ToolMessage`.

**Expect:** `model wants: [{ name: 'lookup_rate', args: { media: 'SVOD', months: 24 } ... }]`, then a final answer quoting `$144,000`.

**Check yourself:** what if the model needs two tools in a row, or the tool fails? The code in this file has no loop to handle it. Day 6's `agent-graph.ts` is that loop, drawn as a graph.

## 5. Retriever

Embeddings turn text into vectors; similar meaning means nearby vectors. A retriever takes a question and returns the closest `Document`s. TypeScript builds one by hand (cosine similarity plus sort) so you can see inside. Python uses `InMemoryVectorStore`, which does the same thing.

**Expect:** for "Who owns The Copper Lanterns?", the top result should be chunk `PCT-T101#c3`, the chain-of-title chunk. Try the "Try it" queries and see where the ranking surprises you.

**Check yourself:** retrieval returns the *closest* chunks, not necessarily the *right* ones. What could Larkmoor do after retrieval to avoid acting on a wrong chunk? (It verifies each citation deterministically.)

**Next:** this retriever searches everything and ranks by meaning only. A real one filters first (who may see what), mixes keyword and meaning search, and is measured. [../LEARN-RAG.md](../LEARN-RAG.md) explains how, and [../rag-lab/README.md](../rag-lab/README.md) lets you run it.

## 6. LCEL chains

`prompt.pipe(model).pipe(parser)` is lessons 1 and 2 glued together. Every piece is a **Runnable** with `invoke`, `stream` and `batch`, so a chain gets all three for free. Python writes it with `|`.

**Expect:** an uppercase subject line, then a list of two (from `batch`). Small local models may ramble on the second input.

**Check yourself:** name three things a straight pipeline can't do. (Branch on a result, loop to retry, pause for a human.) Those are Days 3 and 4.

## 7. Bridge to LangGraph

The same extractor, called as a function and then placed inside a one-node graph. For one step the graph is pure overhead. The payoff is what it makes cheap to add: another node, a conditional edge, a retry cap, a checkpoint.

**Expect:** both lines print the same object.

**Check yourself:** in the graph version, where does the extractor's input come from, and where does its output go? (Read state, return a partial update.) You can now read any node in the Larkmoor guide.

---

## What to read next

- [Learn LangGraph with Larkmoor](../larkmoor-pictures/LEARN-LANGGRAPH.md): the same pieces, now wired into a graph with branches, loops and approval gates.
- [LangGraph for kids](../LANGGRAPH-FOR-KIDS.md): the plain-language version.
