# Day 6: a LangGraph agent that calls our MCP tool (Day 5's time server). Python version.
#
#   START -> agent -> (did the AI ask for a tool?)
#                       |- yes -> tools (runs it on the MCP server) -> back to agent
#                       |- no  -> END (that was the final answer)
#
# Run from this folder:  uv run agent_graph.py "What time is it in Paris?"
#
# Why no adapter library? langchain-mcp-adapters (0.3.1) does not work with
# mcp 2.x yet, so load_mcp_tools() below is our own small bridge. It does what
# the TypeScript adapter does for us.
import asyncio
import os
import sys
from pathlib import Path

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.tools import StructuredTool, ToolException
from langchain_ollama import ChatOllama
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition
from mcp import Client, StdioServerParameters

QUESTION = sys.argv[1] if len(sys.argv) > 1 else "What time is it right now in Tokyo and in London?"
HERE = Path(__file__).parent


async def load_mcp_tools(client: Client) -> list[StructuredTool]:
    """Ask the MCP server for its tools and wrap each one as a LangChain tool."""
    tools = []
    for t in (await client.list_tools()).tools:

        async def call(_name: str = t.name, **kwargs) -> str:
            result = await client.call_tool(_name, kwargs)  # the actual MCP call
            text = "\n".join(c.text for c in result.content if getattr(c, "text", None))
            if result.is_error:
                raise ToolException(text)  # shown to the AI as the tool's answer
            return text

        tools.append(
            StructuredTool(
                name=t.name,
                description=t.description or "",
                args_schema=t.input_schema,  # the JSON schema the server sent us
                coroutine=call,
                handle_tool_error=True,  # errors go back to the AI instead of crashing
            )
        )
    return tools


async def main() -> None:
    # 1. CONNECT to the MCP server. This starts it (like Claude Code did on Day 5).
    server = StdioServerParameters(command="uv", args=["run", "--directory", str(HERE), "time_server.py"])
    async with Client(server) as client:  # the server stops when this block ends
        tools = await load_mcp_tools(client)
        print("tools from MCP server:", ", ".join(t.name for t in tools))

        # 2. MODEL: bind_tools() shows the model the tools' names, descriptions and
        #    inputs, so it can reply with "please call this tool" instead of plain text.
        model = ChatOllama(
            model=os.environ.get("OLLAMA_MODEL", "qwen3.8:27b-mlx"),
            base_url=os.environ.get("OLLAMA_URL", "http://localhost:11434"),
            temperature=0,
        ).bind_tools(tools)

        # 3. NODES
        # STATE is MessagesState: the notebook is now a list of chat messages.
        async def agent(state: MessagesState) -> dict:
            reply = await model.ainvoke(state["messages"])
            return {"messages": [reply]}  # added to the end of the list, not replaced

        # 4. GRAPH. ToolNode runs every tool the AI asked for and adds the results.
        #    tools_condition is a ready-made router: "tools" if the last message
        #    asks for a tool, otherwise END.
        builder = StateGraph(MessagesState)
        builder.add_node("agent", agent)
        builder.add_node("tools", ToolNode(tools))
        builder.add_edge(START, "agent")
        builder.add_conditional_edges("agent", tools_condition, ["tools", END])
        builder.add_edge("tools", "agent")  # after a tool runs, the AI reads the result
        graph = builder.compile()

        diagrams = HERE.parent / "diagrams"
        diagrams.mkdir(exist_ok=True)
        mermaid = graph.get_graph().draw_mermaid()
        (diagrams / "agent-graph-py.md").write_text(f"# Agent graph (Python)\n\n```mermaid\n{mermaid}\n```\n")

        # 5. RUN and show each step.
        print(f"\nyou: {QUESTION}")
        stream = graph.astream(
            {"messages": [HumanMessage(QUESTION)]},
            {"recursion_limit": 10},  # safety cap on loop steps
            stream_mode="updates",
        )
        async for update in stream:
            for node, changes in update.items():
                for msg in changes["messages"]:
                    if isinstance(msg, AIMessage) and msg.tool_calls:
                        for call in msg.tool_calls:
                            print(f"[{node}] asks to call {call['name']}({call['args']})")
                    elif isinstance(msg, ToolMessage):
                        print(f"[{node}] {msg.name} returned: {msg.content}")
                    elif isinstance(msg, AIMessage):
                        print(f"[{node}] final answer:\n{msg.content}")


asyncio.run(main())
