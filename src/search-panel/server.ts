// The search panels for all five companies: keyword and vector search side by side, and a button that runs the real LangGraph graph.
//   npm run search:panel      (needs Qdrant and Ollama running; Fellwright's searches use mlx-serve instead)
// The step pages open it from their "Try the search" button: http://127.0.0.1:4710/?company=larkmoor&case=3
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { CASES, companies, type Company, type Row } from "./companies.js";
import { ensure } from "./vectors.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
process.chdir(ROOT); // the companies' code reads its fixtures by relative path
const PAGE = join(ROOT, "portfolio/walkthrough/search-panel.html");
const RUNNER = fileURLToPath(new URL("./run-case.ts", import.meta.url));

const info = (id: string, c: Company) => ({
  id, name: c.name, badge: c.badge, targets: c.targets, examples: c.examples, columns: c.columns, agent: c.agent,
  cases: CASES.map((caseId) => ({ caseId, ...c.start(caseId) })),
});

async function search(c: Company, target: string, query: string) {
  if (!c.targets.some((t) => t.id === target)) throw new Error("That isn't something this panel searches");
  const timed = async (work: () => Row[] | Promise<Row[]>) => {
    const t0 = performance.now();
    try { return { rows: await work(), ms: Math.round(performance.now() - t0) }; }
    catch (e: any) { return { error: String(e.message ?? e) }; }
  };
  const [keyword, vector] = await Promise.all([timed(() => c.keyword(target, query)), timed(() => c.vector(target, query))]);
  return { keyword, vector, ...c.pool(target) };
}

type Run = { id: string; done: boolean; events: { node: string; lines: string[] }[]; outcome?: { status: string; waitingAt?: string; error?: string } };
let run: Run | null = null;

// The graph runs in its own process, in a throwaway folder that links to the project but has its own empty work/.
// The graphs and their MCP servers write to work/..., so a run here never changes the lesson databases.
function execute(current: Run, company: string, caseId: string) {
  const box = mkdtempSync(join(tmpdir(), `search-panel-${company}-`));
  mkdirSync(join(box, "work"));
  for (const name of ["portfolio", "src", "node_modules", "package.json", "tsconfig.json"]) symlinkSync(join(ROOT, name), join(box, name));
  const env = { ...process.env };
  for (const k of ["FAULT", "VARIANT", "MOCK", "CORVANE_WORK", "CHECKPOINTS", "WREN_DB", "WREN_SEARCH", "EMBED_URL"]) delete env[k];
  const child = spawn(process.execPath, ["--import", "tsx", RUNNER, company, caseId], { cwd: box, env, stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 });
  let errors = "";
  child.stderr.on("data", (d) => { errors = (errors + d).slice(-2000); });
  createInterface({ input: child.stdout }).on("line", (line) => {
    let msg: any;
    try { msg = JSON.parse(line); } catch { return; }
    if (msg.outcome) current.outcome = msg.outcome;
    else if (msg.node) current.events.push(msg);
  });
  child.on("close", () => {
    current.outcome ??= { status: "FAILED", error: errors.trim() || "The run stopped without an answer (it may have taken over two minutes)." };
    current.done = true;
    rmSync(box, { recursive: true, force: true });
  });
}

const send = (res: any, code: number, body: string, type = "text/plain; charset=utf-8") => res.writeHead(code, { "content-type": type, "cache-control": "no-store" }).end(body);
const json = (res: any, value: unknown, code = 200) => send(res, code, JSON.stringify(value), "application/json");

const server = createServer(async (req, res) => {
  const host = req.headers.host ?? "";
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(res, 403, "Forbidden");
  try {
    const url = new URL(req.url!, "http://localhost");
    if (req.method === "GET") {
      if (url.pathname === "/") return send(res, 200, readFileSync(PAGE, "utf8"), "text/html; charset=utf-8");
      if (url.pathname === "/api/companies") return json(res, Object.entries(companies).map(([id, c]) => info(id, c)));
      if (run && url.pathname === `/api/run/${run.id}`) return json(res, run);
    }
    if (req.method === "POST") {
      if (req.headers.origin !== `http://${host}` || req.headers["content-type"] !== "application/json") return send(res, 403, "Forbidden");
      let raw = ""; for await (const c of req) raw += c;
      const body = JSON.parse(raw || "{}");
      const id = String(body.company);
      if (!Object.hasOwn(companies, id)) return send(res, 400, "Unknown company");
      if (url.pathname === "/api/search") {
        const query = String(body.query ?? "").trim();
        if (!query) return send(res, 400, "Type something to search for");
        return json(res, await search(companies[id], String(body.target), query));
      }
      if (url.pathname === "/api/run") {
        if (!CASES.includes(body.caseId)) return send(res, 400, "Unknown case");
        if (run && !run.done) return send(res, 409, "A run is already going. Wait for it to finish.");
        run = { id: randomUUID(), done: false, events: [] };
        execute(run, id, body.caseId);
        return json(res, { id: run.id });
      }
    }
    send(res, 404, "Not found");
  } catch (e: any) { send(res, 400, String(e.message ?? e)); }
});

const port = Number(process.env.PORT ?? 4710);
server.listen(port, "127.0.0.1", () => {
  console.log(`Search panel: http://127.0.0.1:${port}   (Ctrl+C to stop)`);
  // Build any missing Qdrant collections now, so the first search doesn't wait. If Qdrant is off, the search says so later.
  for (const c of Object.values(companies)) if (c.index) ensure(c.index).catch((e) => console.log(e.message));
});
