"""Lesson 3: STRUCTURED OUTPUT. Instead of prose, get an object that matches a schema.
This is what Larkmoor's "extract" node does in LEARN-LANGGRAPH.md.
Run from python/:  uv run lc_lessons/03_structured_output.py
"""
from pydantic import BaseModel, Field

from model import EMAIL, model


class Request(BaseModel):
    licensee: str = Field(description="Buyer company name")
    territory: str = Field(description="e.g. NORDICS, WORLDWIDE")
    media: str = Field(description="e.g. SVOD, TVOD, FREE_TV")
    exclusive: bool
    window_start: str = Field(description="ISO date YYYY-MM-DD")
    window_end: str = Field(description="ISO date YYYY-MM-DD")


# with_structured_output() wraps the model: same invoke(), but returns a validated object.
extractor = model.with_structured_output(Request)
result = extractor.invoke(f"Extract the license request from this email:\n\n{EMAIL}")

print(result)
print("exclusive is a real bool:", isinstance(result.exclusive, bool))

# Try it: add `title_count: int` to the schema and re-run.
# Then make a field required that the email doesn't contain, and see what the model does.
