"""Lesson 1: a chat model takes MESSAGES and returns a MESSAGE.
Run from python/:  uv run lc_lessons/01_model_and_messages.py
"""
from langchain_core.messages import HumanMessage, SystemMessage

from model import EMAIL, model

# A conversation is just a list of messages. Each has a role (system / human / ai).
messages = [
    SystemMessage("You are a licensing assistant at a film studio. Be brief."),
    HumanMessage(f"Summarize this buyer email in one sentence:\n\n{EMAIL}"),
]

# invoke() = send the messages, wait for the full reply.
reply = model.invoke(messages)
print("type:   ", type(reply).__name__)  # AIMessage
print("content:", reply.content)
print("tokens: ", reply.usage_metadata)  # input/output token counts

# stream() = same call, but you get the reply in pieces as it is written.
print("\nstreamed: ", end="")
for chunk in model.stream(messages):
    print(chunk.content, end="", flush=True)
print()

# Try it: change the SystemMessage to "Answer only in French". Add an AIMessage
# and a second HumanMessage to make a 2-turn conversation. What does the model "remember"?
