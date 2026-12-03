# Day 4: memory (checkpointer) + pause for human approval (interrupt). Python version.
#
#   START -> write -> review (PAUSES for you) -> router decides:
#                       |- "approve"      -> publish -> END
#                       |- "reject"       -> cancel  -> END
#                       |- anything else  -> back to write (as feedback)
#
# Saves progress to checkpoints-py.sqlite after every step, so you can quit
# while it is waiting (Ctrl+D or Ctrl+C) and run it again to pick up where you left off.
# Run from this folder: uv run approval_graph.py
# Try the forgetful version with: CHECKPOINT=memory uv run approval_graph.py
import os
import sqlite3
from pathlib import Path
from typing import TypedDict

from langchain_ollama import ChatOllama
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt


# 1. STATE
class State(TypedDict, total=False):
    topic: str
    draft: str
    feedback: str
    status: str


model = ChatOllama(
    model=os.environ.get("OLLAMA_MODEL", "qwen3.8:27b-mlx"),
    base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
    temperature=0,
)


# 2. NODES
def write(state: State) -> State:
    if state.get("feedback"):
        prompt = (
            f"Revise this LinkedIn post.\n\nPost:\n{state['draft']}\n\n"
            f"Reviewer feedback: {state['feedback']}\n\n"
            "Reply with only the revised post, 2 to 3 sentences, no hashtags."
        )
    else:
        prompt = (
            f"Write a LinkedIn post about: {state['topic']}\n\n"
            "Reply with only the post, 2 to 3 sentences, no hashtags."
        )
    reply = model.invoke(prompt)
    return {"draft": str(reply.content).strip()}


def review(state: State) -> State:
    # interrupt() PAUSES the whole graph right here and saves it.
    # When you answer, the graph resumes and interrupt() returns your answer.
    # Note: on resume this node runs again from its first line, so never put
    # anything before interrupt() that should only happen once.
    answer = interrupt({"draft": state["draft"]})
    return {"feedback": str(answer).strip()}


def publish(state: State) -> State:
    # Pretend only. A real app would post to LinkedIn here.
    return {"status": "published (pretend)"}


def cancel(state: State) -> State:
    return {"status": "cancelled"}


# 3. ROUTER: reads your answer and picks the next node.
def route(state: State) -> str:
    answer = state["feedback"].lower()
    if answer == "approve":
        return "publish"
    if answer == "reject":
        return "cancel"
    return "write"  # anything else is feedback: rewrite


# 4. CHECKPOINTER: where the graph saves its progress.
#    InMemorySaver (a.k.a. MemorySaver) forgets everything when the program ends.
#    SqliteSaver writes to a file, so a paused run survives a restart.
use_memory = os.environ.get("CHECKPOINT") == "memory"
if use_memory:
    checkpointer = InMemorySaver()
else:
    db = Path(__file__).parent / "checkpoints-py.sqlite"
    checkpointer = SqliteSaver(sqlite3.connect(db, check_same_thread=False))

# 5. GRAPH
builder = StateGraph(State)
builder.add_node("write", write)
builder.add_node("review", review)
builder.add_node("publish", publish)
builder.add_node("cancel", cancel)
builder.add_edge(START, "write")
builder.add_edge("write", "review")
builder.add_conditional_edges("review", route, ["publish", "cancel", "write"])
builder.add_edge("publish", END)
builder.add_edge("cancel", END)
graph = builder.compile(checkpointer=checkpointer)

diagrams = Path(__file__).parent.parent / "diagrams"
diagrams.mkdir(exist_ok=True)
mermaid = graph.get_graph().draw_mermaid()
(diagrams / "approval-graph-py.md").write_text(f"# Approval graph (Python)\n\n```mermaid\n{mermaid}\n```\n")


def ask_human(question: str) -> str | None:
    """Reads one line you type. Returns None if input ends (Ctrl+D or Ctrl+C)."""
    try:
        return input(question)
    except (EOFError, KeyboardInterrupt):
        return None


# 6. RUN
# A "thread" is one saved conversation. Same thread id = same saved progress.
config = {"configurable": {"thread_id": os.environ.get("THREAD", "demo")}}
print(f"checkpointer: {'memory (forgets on exit)' if use_memory else 'sqlite (checkpoints-py.sqlite)'}\n")

snapshot = graph.get_state(config)
if snapshot.next:
    print("Found a paused run. Picking up where you left off.")
else:
    print("Starting a new run. Writing a draft...")
    graph.invoke(
        {
            "topic": "Week 1 of learning to build AI agent workflows with LangGraph",
            "draft": "",
            "feedback": "",
            "status": "",
        },
        config,
    )
    snapshot = graph.get_state(config)

# While the graph is paused (it has a "next" node waiting), show the draft and ask you.
while snapshot.next:
    print(f"\n--- DRAFT ---\n{snapshot.values['draft']}\n-------------")
    answer = ask_human('Type "approve", "reject", or feedback to revise: ')
    if answer is None:
        if use_memory:
            print("\n\nStopped. Memory mode: this paused run is lost now that the program ends.")
        else:
            print("\n\nPaused and saved. Run the same command again to continue.")
        raise SystemExit(0)
    if not answer.strip():
        continue  # ignore empty lines
    if answer.strip().lower() not in ("approve", "reject"):
        print("Revising...")
    # Command(resume=...) wakes the graph up and hands your answer to interrupt().
    graph.invoke(Command(resume=answer), config)
    snapshot = graph.get_state(config)

print(f"\nfinal status: {snapshot.values['status']}")
