# Day 5: first MCP server (Python version). It offers one tool, get_time.
#
# An MCP server is a small program that hands tools to an AI.
# The AI (Claude Code, Claude Desktop, or our own LangGraph agent on Day 6)
# starts this program, asks "what tools do you have?", and calls them.
#
# It talks over stdin/stdout ("stdio"), so NEVER use print() here:
# stdout is reserved for MCP messages. Print to sys.stderr for debugging.
#
# Connected to Claude Code through .mcp.json in the project root.
# Note: this is mcp 2.x, where the old "FastMCP" class is called MCPServer.
from datetime import datetime
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

server = MCPServer("time-py")


@server.tool()
def get_time(
    timezone: Annotated[str, Field(description='IANA time zone name, e.g. "Asia/Tokyo"')] = "UTC",
) -> str:
    """Get the current date and time in a time zone.

    Use an IANA time zone name such as "America/New_York", "Europe/London" or "Asia/Tokyo".
    """
    # The function name, docstring and type hints (plus Field descriptions)
    # become the tool's name, description and inputs. The AI reads them to decide when to use it.
    try:
        now = datetime.now(ZoneInfo(timezone))
    except (ZoneInfoNotFoundError, ValueError):
        # ToolError tells the AI the call failed AND passes it this message, so it can
        # fix its input and retry. (Any other exception hides the message: "Error executing tool".)
        raise ToolError(f'Unknown time zone "{timezone}". Use an IANA name like "Asia/Tokyo".')
    return f"{timezone}: {now.strftime('%A, %B %-d, %Y at %-I:%M:%S %p %Z')}"


if __name__ == "__main__":
    server.run()  # stdio by default
