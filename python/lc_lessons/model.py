"""Shared model setup for the LangChain lessons. Same env vars as your LangGraph days."""
import os
from pathlib import Path

from langchain_ollama import ChatOllama, OllamaEmbeddings

model = ChatOllama(
    model=os.environ.get("OLLAMA_MODEL", "qwen3.8:27b-mlx"),
    base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
    temperature=0,
)

embeddings = OllamaEmbeddings(
    model=os.environ.get("OLLAMA_EMBED_MODEL", "nomic-embed-text"),
    base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
)

# Larkmoor case 01: Nordhavn Play asks to license 4 titles. Paths are from this file,
# so you can run the lessons from the python/ folder.
ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "portfolio" / "larkmoor-pictures" / "fixtures"
EMAIL = (FIXTURES / "case-01-clean-auto" / "email.txt").read_text()
