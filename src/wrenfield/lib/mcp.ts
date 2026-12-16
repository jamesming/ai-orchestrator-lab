// Step 12: the graph's connection to chart-mcp. One server per signed-in session (practice + patient).
// Like Day 6, but here our code decides when a tool is called.
import { MCPAdapter } from "@langchain/mcp-adapters";

const serverFile = new URL("../servers/chart-mcp.ts", import.meta.url).pathname;
type Who = { tenantId: string; patientId: string };
type Conn = { mcp: MCPAdapter; tools: Awaited<ReturnType<MCPAdapter["listTools"]>> };
// Step 18: remember the PROMISE, not the finished connection. Two searches that start together
// must share one server. Storing the result only after connecting would start two.
const open = new Map<string, Promise<Conn>>();

function connect(who: Who): Promise<Conn> {
  const key = `${who.tenantId}:${who.patientId}`;
  let conn = open.get(key);
  if (!conn) {
    conn = (async () => {
      const env = { ...(process.env as Record<string, string>), WREN_TENANT: who.tenantId, WREN_PATIENT: who.patientId };
      const mcp = new MCPAdapter({ servers: { chart: { transport: "stdio", command: "npx", args: ["tsx", serverFile], env } } });
      return { mcp, tools: await mcp.listTools() };
    })();
    open.set(key, conn);
  }
  return conn;
}

// callTool(session, "search_chart", {...}) -> parsed JSON. Throws with the server's error code if refused.
export async function callTool(who: Who, name: string, args: Record<string, unknown>) {
  const { tools } = await connect(who);
  const tool = tools.find((t) => t.name === `chart_${name}`);
  if (!tool) throw new Error(`chart-mcp has no tool ${name}`);
  const out = await tool.invoke(args);
  const text = typeof out === "string" ? out : JSON.stringify(out);
  try { return JSON.parse(text); } catch { throw new Error(text); }
}

export async function closeAll() {
  for (const conn of open.values()) await (await conn).mcp.close();
  open.clear();
}
