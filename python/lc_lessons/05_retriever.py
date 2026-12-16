"""Lesson 5: EMBEDDINGS and a RETRIEVER. Turn text into vectors, find the closest chunks.
Needs an embedding model:  ollama pull nomic-embed-text
Run from python/:  uv run lc_lessons/05_retriever.py
"""
import json

from langchain_core.documents import Document
from langchain_core.vectorstores import InMemoryVectorStore

from model import FIXTURES, embeddings

# Real Larkmoor contract chunks (17 of them).
rows = [json.loads(line) for line in (FIXTURES / "corpus" / "chunks.jsonl").read_text().splitlines()]
docs = [Document(page_content=r["text"], metadata={"chunkId": r["chunkId"]}) for r in rows]

# A vector store embeds each doc and remembers the vectors.
store = InMemoryVectorStore.from_documents(docs, embeddings)

# A retriever is anything with invoke(query) -> list[Document]. A store makes one for you.
retriever = store.as_retriever(search_kwargs={"k": 3})

for d in retriever.invoke("Who owns The Copper Lanterns?"):
    print(d.metadata["chunkId"], "\n  ", d.page_content[:120], "\n")

# The TypeScript version builds the same thing by hand (cosine similarity + sort) so you can see inside it.
# Try it: search "music clearance restrictions" or "exclusive window". Try k=1 and k=10.
# Where would a wrong answer come from? (The top chunk isn't always the right one. That's why Larkmoor verifies citations.)
