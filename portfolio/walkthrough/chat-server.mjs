// Serves the portfolio on localhost and answers the step pages' chat with Claude or Qwen 4.
// No API (application programming interface) keys: Claude runs your own `claude` command (read-only), Qwen runs on this computer through mlx-serve (MLX, Apple's machine-learning library).
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)); // portfolio/
const PORT = Number(process.env.PORT ?? 4600);
const MLX = process.env.MLX_URL ?? "http://127.0.0.1:11235/v1/chat/completions";
const QWEN = process.env.QWEN_MODEL ?? "mlx-community/Qwen4-35B-A3B-4bit";
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const GALLERY = Number(process.env.GALLERY_PORT ?? 5001); // your gallery app shows these pages too
const GALLERIES = [`http://localhost:${GALLERY}`, `http://127.0.0.1:${GALLERY}`];
const FOLDERS = { brackwater: "brackwater-specialty", wrenfield: "wrenfield-health", larkmoor: "larkmoor-pictures", fellwright: "fellwright-quist", corvane: "corvane-cold-chain", rookhollow: "rookhollow-ops" };
// Rookhollow's code lives in the repo's src/, not in its portfolio folder, so Claude may read that folder too.
const EXTRA_DIRS = { rookhollow: [fileURLToPath(new URL("../../src/rookhollow", import.meta.url))] };
const TYPES = { ".html": "text/html", ".png": "image/png", ".jpg": "image/jpeg", ".mp4": "video/mp4", ".pdf": "application/pdf", ".json": "application/json", ".svg": "image/svg+xml" };

const SYSTEM = `You are the tutor in the side panel of a step-by-step page that explains a LangGraph agent built for a fictitious company. All data is made up.
Each question starts with a [Viewing ...] block saying which step and node the reader is on right now. Answer about that node unless they ask about something else.
Answer in plain, everyday words, short: a few sentences or a short list. The panel is narrow, so no tables and no headings.
The first time you use an acronym, put its full words in parentheses right after it.
If you don't know, say so.`;
const CLAUDE_FILES = `\nYou can read files in this company's folder to check facts. Ignore graph-steps.html: it is the built page and very large.`;
const QWEN_FILES = `\nYou cannot open files. You are given the code for this step with the question; don't guess about code you weren't shown.`;

const text = (res, code, body) => res.writeHead(code, { "content-type": "text/plain; charset=utf-8" }).end(body);

const chat = (res, { company, message, context, session }) => {
  if (!FOLDERS[company] || typeof message !== "string" || !message.trim()) return text(res, 400, "Bad request");
  const resume = /^[0-9a-f-]{36}$/.test(session ?? "");
  const id = resume ? session : randomUUID();
  const child = spawn("claude", [
    "-p", "--output-format", "stream-json", "--include-partial-messages", "--verbose",
    "--restricted", "--tools", "Read,Grep,Glob", "--strict-mcp-config", "--disable-slash-commands",
    "--append-system-prompt", SYSTEM + CLAUDE_FILES,
    ...(process.env.CHAT_MODEL ? ["--model", process.env.CHAT_MODEL] : []),
    ...(resume ? ["--resume", id] : ["--session-id", id]),
    ...(EXTRA_DIRS[company] ?? []).flatMap((dir) => ["--add-dir", dir]), // last: it takes every argument after it
  ], { cwd: join(ROOT, FOLDERS[company]) });
  child.stdin.end(`${context}\n\n${message}`);

  res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "x-session": id, "cache-control": "no-store" });
  res.flushHeaders();
  let wrote = false, failed = "", errors = "";
  child.stderr.on("data", (d) => (errors += d));
  createInterface({ input: child.stdout }).on("line", (line) => {
    let m;
    try { m = JSON.parse(line); } catch { return; }
    const e = m.type === "stream_event" && m.event;
    // Text before and after a file read arrives as separate blocks.
    if (e?.type === "content_block_start" && e.content_block.type === "text" && wrote) res.write("\n\n");
    if (e?.type === "content_block_delta" && e.delta.type === "text_delta") { wrote = true; res.write(e.delta.text); }
    if (m.type === "result" && m.is_error) failed = m.result || m.subtype;
  });
  child.on("error", (e) => res.end(`Could not run "claude": ${e.message}`));
  child.on("close", (code) => res.end(failed || code ? `\n\n[Claude stopped: ${failed || errors.trim() || `exit ${code}`}]` : ""));
  res.on("close", () => child.kill()); // the reader pressed Stop or closed the page
};

/** The server keeps no conversation, so the page sends the earlier turns each time. */
const qwen = async (res, { company, message, context, history }) => {
  if (!FOLDERS[company] || typeof message !== "string" || !message.trim()) return text(res, 400, "Bad request");
  const earlier = (Array.isArray(history) ? history : [])
    .filter((m) => ["user", "assistant"].includes(m?.role) && typeof m.content === "string");
  const stop = new AbortController();
  res.on("close", () => stop.abort());
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  res.flushHeaders();
  try {
    const reply = await fetch(MLX, {
      method: "POST", signal: stop.signal,
      body: JSON.stringify({ model: QWEN, stream: true, chat_template_kwargs: { enable_thinking: false }, messages: [{ role: "system", content: SYSTEM + QWEN_FILES }, ...earlier, { role: "user", content: `${context}\n\n${message}` }] }),
    });
    if (!reply.ok) throw new Error((await reply.text()).trim() || `mlx-serve said ${reply.status}`);
    for await (const line of createInterface({ input: Readable.fromWeb(reply.body) })) {
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue; // server-sent events: skip keepalives and the end marker
      const m = JSON.parse(line.slice(6));
      if (m.error) throw new Error(m.error.message ?? m.error);
      const piece = m.choices?.[0]?.delta?.content;
      if (piece) res.write(piece);
    }
  } catch (e) {
    if (!stop.signal.aborted) res.write(`\n\n[Qwen stopped: ${e.cause?.code === "ECONNREFUSED" ? "mlx-serve is not running on port 11235. Start it and ask again." : e.message}]`);
  }
  res.end();
};

const serve = (req, res) => {
  let path;
  try { path = join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)); } catch { return text(res, 400, "Bad path"); }
  const hidden = path.slice(ROOT.length).split(sep).some((p) => p.startsWith(".") || p === "node_modules");
  let info;
  try { info = statSync(path); } catch { return text(res, 404, "Not found"); }
  if (!path.startsWith(ROOT) || hidden || !info.isFile()) return text(res, 404, "Not found");
  // Everything else is plain text, so .jsonl and .eml evidence links open in the browser.
  res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/plain; charset=utf-8", "content-length": info.size });
  createReadStream(path).pipe(res);
};

createServer((req, res) => {
  // Only this page may talk to the server: the Host check stops DNS (domain name system) rebinding, the Origin check stops other websites.
  if (!HOSTS.includes(req.headers.host)) return text(res, 403, "Forbidden");
  if (req.method === "GET") return serve(req, res);
  const { origin } = req.headers;
  if (GALLERIES.includes(origin)) {
    // Lets the page served by the gallery read the answer (CORS, cross-origin resource sharing).
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("access-control-expose-headers", "x-session");
    if (req.method === "OPTIONS") return res.writeHead(204, { "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type" }).end();
  }
  if (req.method !== "POST" || req.url !== "/chat") return text(res, 404, "Not found");
  if ((origin !== `http://${req.headers.host}` && !GALLERIES.includes(origin)) || req.headers["content-type"] !== "application/json") return text(res, 403, "Forbidden");
  let body = "";
  req.on("data", (d) => { body += d; if (body.length > 400_000) req.destroy(); });
  req.on("end", () => {
    let data;
    try { data = JSON.parse(body); } catch { return text(res, 400, "Bad request"); }
    (data?.model === "qwen" ? qwen : chat)(res, data ?? {});
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log("Open a step page with chat:");
  for (const folder of Object.values(FOLDERS)) console.log(`  http://127.0.0.1:${PORT}/${folder}/graph-steps.html`);
});
