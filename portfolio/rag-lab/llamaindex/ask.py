"""The whole of RAG end to end: retrieve from Qdrant, then have a local Ollama model answer from what came back.

  uv run ask.py                                             a default question
  uv run ask.py "is the heart pumping well?" pt-1003        ask about one patient's chart
  uv run ask.py "what GFR range is stage 4"                 no patient: searches the guidelines
  CHAT_MODEL=gemma4:26b uv run ask.py ...                   try another model
"""

import os
import sys

from llama_index.core import PromptTemplate, get_response_synthesizer
from llama_index.llms.ollama import Ollama

from rag import OLLAMA_URL, build_index, search

args = sys.argv[1:]
question = args[0] if args else "has this patient's kidney function changed, and what was done about it?"
patient = args[1] if len(args) > 1 else (None if args else "pt-1002")

hits = search(build_index("nomic"), question, patient, strict=True, k=3)
print(f"Question: {question}\nSearching:  {patient + chr(39) + 's chart' if patient else 'the guidelines'}\n")
print("Retrieved:")
for h in hits:
    print(f"  {h.score:.2f}  {h.node.metadata['chunkId']}\n        {h.node.text}")
if not hits:
    sys.exit("  nothing. Not asking the model: it would have to make the answer up.")

prompt = PromptTemplate(
    "Passages:\n{context_str}\n\n"
    "Answer the question using only the passages. After each claim, put the chunkId it came from in [brackets]. "
    "If the passages do not contain the answer, say you could not find it.\n\nQuestion: {query_str}\nAnswer: "
)
llm = Ollama(model=os.environ.get("CHAT_MODEL", "gemma4:12b"), base_url=OLLAMA_URL, request_timeout=180, context_window=8192, thinking=False)
answer = get_response_synthesizer(llm=llm, text_qa_template=prompt).synthesize(question, nodes=hits)
print(f"\nAnswer ({llm.model}):\n{answer}")
