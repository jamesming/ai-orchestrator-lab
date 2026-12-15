// The MCP (Model Context Protocol) server in front of the pretend infrastructure. It adds no rules of its own:
// every call goes through the gateway. Who is calling comes from the signed session, never from a tool argument.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ALLOWED, createGateway, SCHEMAS, type Tool } from "../lib/gateway.js";
import { readSession } from "../lib/tokens.js";

const Authorization = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("delegation"), policyId: z.string() }),
  z.strictObject({ kind: z.literal("approval"), token: z.string() }),
]);

export function buildServer(sessionToken: string, gateway = createGateway()) {
  const session = readSession(sessionToken);
  if (!session) throw new Error("BAD_SESSION");
  const server = new McpServer({ name: "rook-ops", version: "1.0.0" });
  // A step is only shown the tools it may use. The gateway checks again on every call.
  for (const tool of ALLOWED[session.node]) {
    server.registerTool(tool, {
      description: `Rookhollow ${tool}`,
      inputSchema: (SCHEMAS[tool as Tool] as z.ZodObject).extend({ authorization: Authorization.optional() }),
    }, async ({ authorization, ...args }: any) => {
      const result = await gateway.call(sessionToken, tool, args, authorization);
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }], isError: !result.ok };
    });
  }
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildServer(process.env.ROOK_SESSION ?? "").connect(new StdioServerTransport());
  console.error("rook-ops MCP server running on stdio");
}
