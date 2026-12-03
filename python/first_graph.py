# Day 2: first graph (Python version). 2 nodes, connected in a line:
#   START -> ask -> count -> END
# Prints the state after each node runs.
# Run from this folder: uv run first_graph.py
import os
from pathlib import Path
from typing import TypedDict

from langchain_ollama import ChatOllama
from langgraph.graph import END, START, StateGraph


# 1. The STATE: the shared "clipboard" every node can read and write.
class State(TypedDict, total=False):
    question: str
    answer: str
    word_count: int


model = ChatOllama(
    model=os.environ.get("OLLAMA_MODEL", "qwen3.8:27b-mlx"),
    base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
    temperature=0,
)


# 2. The NODES: plain functions. Each gets the state and returns only
#    the fields it wants to change.
def ask(state: State) -> State:
    reply = model.invoke(state["question"])
    return {"answer": str(reply.content).strip()}


def count(state: State) -> State:
    return {"word_count": len(state["answer"].split())}


# 3. The GRAPH: add the nodes, then draw arrows (edges) between them.
builder = StateGraph(State)
builder.add_node("ask", ask)
builder.add_node("count", count)
builder.add_edge(START, "ask")
builder.add_edge("ask", "count")  # the one edge between our two nodes
builder.add_edge("count", END)
graph = builder.compile()

# Save a picture of the graph (Mermaid diagram) to diagrams/first-graph.md.
diagrams = Path(__file__).parent.parent / "diagrams"
diagrams.mkdir(exist_ok=True)
mermaid = graph.get_graph().draw_mermaid()
(diagrams / "first-graph.md").write_text(f"# First graph\n\n```mermaid\n{mermaid}\n```\n")
print("diagram saved to diagrams/first-graph.md\n")

# 4. RUN it. stream() hands back each node's changes as it finishes.
state: State = {"question": "In one sentence, what does an AI orchestrator do?"}
print("start:", state)

for update in graph.stream(state, stream_mode="updates"):
    for node, changes in update.items():
        state = {**state, **changes}
        print(f'\nafter "{node}":', state)
