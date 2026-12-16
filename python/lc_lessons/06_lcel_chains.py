"""Lesson 6: LCEL. `a | b | c` chains pieces; each output feeds the next input.
Every piece is a "Runnable" with the same methods: invoke, stream, batch.
Run from python/:  uv run lc_lessons/06_lcel_chains.py
"""
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnableLambda

from model import EMAIL, model

prompt = ChatPromptTemplate.from_messages([
    ("human", "Write a one-line subject for a reply to this email:\n\n{email}"),
])
shout = RunnableLambda(lambda s: s.upper())  # any function becomes a Runnable

# Lesson 2's three manual steps, as one chain (the | operator is the same as .pipe()):
chain = prompt | model | StrOutputParser() | shout

print(chain.invoke({"email": EMAIL}))

# Same chain, other methods for free:
print(chain.batch([{"email": EMAIL}, {"email": "Hi, need a quote for one title, worldwide, FREE_TV."}]))

# Try it: add `| RunnableLambda(len)` at the end.
# A chain is a straight line with no branches, loops or memory. That is the limit LangGraph removes.
