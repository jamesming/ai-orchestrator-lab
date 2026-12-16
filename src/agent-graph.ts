// Day 6: a LangGraph agent that calls our MCP tool (Day 5's time server).
//
//   START -> agent -> (did the AI ask for a tool?)
//                       |- yes -> tools (runs it on the MCP server) -> back to agent
//                       |- no  -> END (that was the final answer)
//
// Ask your own question:  npm run agent -- "What time is it in Paris?"
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { ToolNode, toolsCondition } from "@langchain/langgraph/prebuilt";
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { MCPAdapter } from "@langchain/mcp-adapters";
import { ChatOllama } from "@langchain/ollama";
import { mkdirSync, writeFileSync } from "node:fs";

const question = process.argv[2] ?? "What time is it right now in Tokyo and in London?";

// 1. CONNECT to the MCP server. The adapter starts it (like Claude Code did on Day 5),
//    asks for its tools, and wraps each one as a LangChain tool.
//    Tool names get the server name in front: get_time -> time_get_time.
const mcp = new MCPAdapter({
  servers: { time: { transport: "stdio", command: "npx", args: ["tsx", "src/time-server.ts"] } },
});

try {
  const tools = await mcp.listTools();
  console.log("tools from MCP server:", tools.map((t) => t.name).join(", "));

  // 2. MODEL: bindTools() shows the model the tools' names, descriptions and inputs,
  //    so it can reply with "please call this tool" instead of plain text.
  const model = new ChatOllama({
    model: process.env.OLLAMA_MODEL ?? "qwen3.8:27b-mlx",
    baseUrl: process.env.OLLAMA_URL ?? "http://localhost:11434",
    temperature: 0,
  }).bindTools(tools);

  // 3. NODES
  // STATE is MessagesAnnotation: the notebook is now a list of chat messages.
  async function agent(state: typeof MessagesAnnotation.State) {
    const reply = await model.invoke(state.messages);
    return { messages: [reply] }; // added to the end of the list, not replaced
  }
  // ToolNode is a ready-made node: it runs every tool the AI asked for
  // and adds the results to the messages.
  const toolNode = new ToolNode(tools);

  // 4. GRAPH. toolsCondition is a ready-made router:
  //    "tools" if the last message asks for a tool, otherwise END.
  const graph = new StateGraph(MessagesAnnotation)
    .addNode("agent", agent)
    .addNode("tools", toolNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", toolsCondition, ["tools", END])
    .addEdge("tools", "agent") // after a tool runs, the AI reads the result
    .compile();

  mkdirSync("diagrams", { recursive: true });
  const mermaid = (await graph.getGraphAsync()).drawMermaid();
  writeFileSync("diagrams/agent-graph.md", "# Agent graph\n\n```mermaid\n" + mermaid + "```\n");

  // 5. RUN and show each step.
  console.log(`\nyou: ${question}`);
  const stream = await graph.stream(
    { messages: [new HumanMessage(question)] },
    { streamMode: "updates", recursionLimit: 10 }, // safety cap on loop steps
  );
  for await (const update of stream) {
    for (const [node, changes] of Object.entries(update)) {
      for (const msg of (changes as { messages: unknown[] }).messages) {
        if (msg instanceof AIMessage && msg.tool_calls?.length) {
          for (const call of msg.tool_calls) console.log(`[${node}] asks to call ${call.name}(${JSON.stringify(call.args)})`);
        } else if (msg instanceof ToolMessage) {
          console.log(`[${node}] ${msg.name} returned: ${msg.content}`);
        } else if (msg instanceof AIMessage) {
          console.log(`[${node}] final answer:\n${msg.content}`);
        }
      }
    }
  }
} finally {
  await mcp.close(); // stop the MCP server we started
}
