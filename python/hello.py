# Day 1: prove the model connection works (Python version).
# Run from this folder: uv run hello.py
import os

from langchain_ollama import ChatOllama

model = ChatOllama(
    model=os.environ.get("OLLAMA_MODEL", "qwen3.8:27b-mlx"),
    base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
    temperature=0,
)

reply = model.invoke("In one sentence, what does an AI orchestrator do?")
print(reply.content)
