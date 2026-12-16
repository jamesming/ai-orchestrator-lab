// Shared model setup for the LangChain lessons. Same env vars as your LangGraph days.
import { ChatOllama, OllamaEmbeddings } from "@langchain/ollama";
import { readFileSync } from "node:fs";

export const model = new ChatOllama({
  model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b-mlx",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  temperature: 0,
});

export const embeddings = new OllamaEmbeddings({
  model: process.env.OLLAMA_EMBED_MODEL ?? "nomic-embed-text",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
});

// Larkmoor case 01: Nordhavn Play asks to license 4 titles. Run from the project root.
export const EMAIL = readFileSync(
  "portfolio/larkmoor-pictures/fixtures/case-01-clean-auto/email.txt",
  "utf8",
);
