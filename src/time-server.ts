// Day 5: first MCP server. It offers one tool, get_time.
//
// An MCP server is a small program that hands tools to an AI.
// The AI (Claude Code, Claude Desktop, or our own LangGraph agent on Day 6)
// starts this program, asks "what tools do you have?", and calls them.
//
// It talks over stdin/stdout ("stdio"), so NEVER use console.log() here:
// stdout is reserved for MCP messages. Use console.error() for debugging.
//
// Connected to Claude Code through .mcp.json in the project root.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "time-ts", version: "1.0.0" });

server.registerTool(
  "get_time",
  {
    // The AI reads this description to decide WHEN to use the tool.
    description:
      "Get the current date and time in a time zone. " +
      'Use an IANA time zone name such as "America/New_York", "Europe/London" or "Asia/Tokyo".',
    // The inputs, with a description for each. The AI fills these in.
    inputSchema: {
      timezone: z.string().default("UTC").describe('IANA time zone name, e.g. "Asia/Tokyo"'),
    },
  },
  async ({ timezone }) => {
    try {
      const text = new Date().toLocaleString("en-US", {
        timeZone: timezone,
        dateStyle: "full",
        timeStyle: "long",
      });
      return { content: [{ type: "text", text: `${timezone}: ${text}` }] };
    } catch {
      // isError tells the AI the call failed, so it can fix its input and retry.
      return {
        isError: true,
        content: [{ type: "text", text: `Unknown time zone "${timezone}". Use an IANA name like "Asia/Tokyo".` }],
      };
    }
  },
);

await server.connect(new StdioServerTransport());
console.error("time-ts MCP server running on stdio");
