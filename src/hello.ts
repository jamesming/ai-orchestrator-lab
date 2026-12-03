// Day 1: prove the model connection works.
// Uses a local model through Ollama (free, nothing leaves the machine).
// Change the model with: OLLAMA_MODEL=other-model npm run hello
import { ChatOllama } from "@langchain/ollama";

const model = new ChatOllama({
  model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b-mlx",
  baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
  temperature: 0,
});

const reply = await model.invoke(
  "In one sentence, what does an AI orchestrator do?"
);
console.log(reply.content);
