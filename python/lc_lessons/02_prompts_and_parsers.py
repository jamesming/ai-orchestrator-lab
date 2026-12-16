"""Lesson 2: a PROMPT TEMPLATE fills in blanks; a PARSER cleans up the reply.
Run from python/:  uv run lc_lessons/02_prompts_and_parsers.py
"""
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate

from model import EMAIL, model

prompt = ChatPromptTemplate.from_messages([
    ("system", "You are a licensing assistant at a film studio. Be brief."),
    ("human", "In {style} style, what territory and media is this buyer asking for?\n\n{email}"),
])

# Step by step, so you can see what each piece does:
filled = prompt.invoke({"style": "bullet-point", "email": EMAIL})
print("1. prompt   ->", type(filled).__name__, f"({len(filled.to_messages())} messages)")

reply = model.invoke(filled)
print("2. model    ->", type(reply).__name__)

text = StrOutputParser().invoke(reply)
print("3. parser   ->", type(text).__name__, "\n\n" + text)

# Try it: pass style="one word". Remove a variable from the invoke() call and read the error.
