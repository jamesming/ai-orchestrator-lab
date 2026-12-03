# Day 3: branching + retry loop (Python version).
#
#   START -> ask -> count -> (router decides)
#                              |- short enough       -> accept -> END
#                              |- too long, tries < 3 -> back to ask
#                              |- too long, tries = 3 -> give_up -> END
#
# Run from this folder: uv run retry_graph.py
# Try forcing the "give_up" path with: MAX_WORDS=0 uv run retry_graph.py
import os
from pathlib import Path
from typing import TypedDict

from langchain_ollama import ChatOllama
from langgraph.graph import END, START, StateGraph

MAX_WORDS = int(os.environ.get("MAX_WORDS", 15))
MAX_ATTEMPTS = 3


# 1. STATE: the notebook passed between nodes.
class State(TypedDict, total=False):
    question: str
    answer: str
    word_count: int
    attempts: int
    result: str


model = ChatOllama(
    model=os.environ.get("OLLAMA_MODEL", "qwen3.8:27b-mlx"),
    base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
    temperature=0,
)


# 2. NODES
def ask(state: State) -> State:
    # First try: just ask. Retries: tell the model what went wrong last time.
    if "answer" in state:
        prompt = (
            f"{state['question']}\n\nYour last answer was {state['word_count']} words. "
            f"Answer again in {MAX_WORDS} words or fewer."
        )
    else:
        prompt = state["question"]
    reply = model.invoke(prompt)
    return {
        "answer": str(reply.content).strip(),
        "attempts": state.get("attempts", 0) + 1,
    }


def count(state: State) -> State:
    return {"word_count": len(state["answer"].split())}


def accept(state: State) -> State:
    return {"result": f"accepted after {state['attempts']} attempt(s)"}


def give_up(state: State) -> State:
    return {"result": f"gave up after {state['attempts']} attempts"}


# 3. ROUTER: not a node. It just reads the notebook and returns
#    the NAME of the node to go to next.
def route(state: State) -> str:
    # An empty answer never passes, even if it is technically "short enough".
    if 0 < state["word_count"] <= MAX_WORDS:
        return "accept"
    if state["attempts"] < MAX_ATTEMPTS:
        return "ask"  # loop back and retry
    return "give_up"


# 4. GRAPH
builder = StateGraph(State)
builder.add_node("ask", ask)
builder.add_node("count", count)
builder.add_node("accept", accept)
builder.add_node("give_up", give_up)
builder.add_edge(START, "ask")
builder.add_edge("ask", "count")
# The conditional edge: after "count", call route() to pick the next node.
# The list names every place it might go (used to draw the diagram).
builder.add_conditional_edges("count", route, ["accept", "ask", "give_up"])
builder.add_edge("accept", END)
builder.add_edge("give_up", END)
graph = builder.compile()

diagrams = Path(__file__).parent.parent / "diagrams"
diagrams.mkdir(exist_ok=True)
mermaid = graph.get_graph().draw_mermaid()
(diagrams / "retry-graph-py.md").write_text(f"# Retry graph (Python)\n\n```mermaid\n{mermaid}\n```\n")
print("diagram saved to diagrams/retry-graph-py.md")
print(f"rule: answer must be {MAX_WORDS} words or fewer\n")

# 5. RUN
state: State = {"question": "In one sentence, what does an AI orchestrator do?"}
for update in graph.stream(state, stream_mode="updates"):
    for node, changes in update.items():
        state = {**state, **changes}
        print(f'after "{node}":', changes)
print("\nfinal:", state["result"])
