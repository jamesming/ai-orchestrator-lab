"""Lesson 7: the SAME extract task, first as a chain, then as a one-node LangGraph.
The graph adds nothing for one step. Notice what it makes EASY to add next.
Run from python/:  uv run lc_lessons/07_bridge_to_langgraph.py
"""
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel

from model import EMAIL, model


class Request(BaseModel):
    territory: str
    media: str
    exclusive: bool


extractor = model.with_structured_output(Request)

# A) LangChain only: a function call.
print("chain:", extractor.invoke(f"Extract the license request:\n\n{EMAIL}"))


# B) LangGraph: the same extractor is now one NODE inside shared STATE.
class State(TypedDict, total=False):
    email: str
    request: Request


def extract(state: State) -> State:
    return {"request": extractor.invoke(f"Extract the license request:\n\n{state['email']}")}


graph = (
    StateGraph(State)
    .add_node("extract", extract)
    .add_edge(START, "extract")
    .add_edge("extract", END)
    .compile()
)
print("graph:", graph.invoke({"email": EMAIL})["request"])

# Try it: add a second node "check" that sets request.exclusive back to False if territory is "WORLDWIDE",
# then add a conditional edge. That's Day 3. You just did it with LangChain pieces inside.
