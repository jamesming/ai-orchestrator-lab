"""Lesson 4: TOOLS. The model can't run code. It can only ASK for a tool call.
You run the tool and hand the result back. (LangGraph automates this loop for you.)
Run from python/:  uv run lc_lessons/04_tools.py
"""
from langchain_core.messages import HumanMessage
from langchain_core.tools import tool

from model import model

RATE_CARD = {"SVOD": 6000, "TVOD": 3500, "FREE_TV": 9000}


@tool
def lookup_rate(media: str, months: int) -> str:
    """Price one title for a media type over a number of months, from the rate card."""
    monthly = RATE_CARD.get(media.upper())
    return f"${monthly * months} for {months} months of {media}" if monthly else f"unknown media: {media}"


# bind_tools() shows the model the tool's name, docstring and input types.
model_with_tools = model.bind_tools([lookup_rate])

messages = [HumanMessage("What does one title cost for 24 months of SVOD?")]
ask = model_with_tools.invoke(messages)
print("model wants:", ask.tool_calls)  # [{'name': 'lookup_rate', 'args': {...}, 'id': ...}]

# Run what it asked for, send the ToolMessage back, get the final answer.
messages.append(ask)
for call in ask.tool_calls:
    messages.append(lookup_rate.invoke(call))  # returns a ToolMessage tied to call["id"]
final = model_with_tools.invoke(messages)
print("final:", final.content)

# Try it: ask something that needs no tool ("What is SVOD?"). Is tool_calls empty?
# If the model asked for a SECOND tool, nothing above would run it. That gap is what LangGraph fills.
