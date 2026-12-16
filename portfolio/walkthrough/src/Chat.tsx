// The far-right panel: chat with Claude or Qwen 4 about the step on screen. Needs `npm run chat` (see chat-server.mjs).
import { useEffect, useRef, useState } from "react";
import type { Company } from "./company";
import { routerFor } from "./graph-view";

const MODELS = { claude: "Claude", qwen: "Qwen 4" };
type Model = keyof typeof MODELS;
/** `who` is missing on questions, and on answers saved before there was a choice (those were Claude's). */
type Message = { role: "you" | "claude"; who?: Model; text: string; step: number; node: string };
type Saved = { session?: string; messages: Message[] };

// Opened from your gallery (port 5001), the questions go to the chat server; otherwise it served the page itself.
const CHAT_URL = location.port === "5001" ? "http://127.0.0.1:4600/chat" : "/chat";

const load = (key: string): Saved => {
  try { return { messages: [], ...JSON.parse(localStorage.getItem(key) ?? "{}") }; } catch { return { messages: [] }; }
};
const save = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: the chat still works */ } };

const label = (node: string) => (node === "__start__" ? "START" : node === "__end__" ? "END" : node.replace(/^__(\w+)__$/, "$1"));

/** Everything Claude is told about where you are. Sent with every question, because the step changes between them. */
const contextOf = (c: Company, step: number) => {
  const s = c.path[step];
  const seen = c.state[step];
  const script = c.scripts[s.node];
  const fields = Object.keys(seen?.changed ?? {});
  const calls = (seen?.calls ?? []).map((x) => `${x.server}.${x.tool}`);
  return [
    `[Viewing ${c.brand}, step ${step + 1} of ${c.path.length}, node "${s.node}"${script ? `, script ${script.file}` : ""}]`,
    `On screen: ${s.say}`,
    `What's happening: ${s.what}`,
    `Why it matters: ${s.why}`,
    s.out && `What comes out: ${s.out}`,
    fields.length && `State fields this node changed: ${fields.join(", ")}`,
    calls.length && `Tool calls: ${calls.join(", ")}`,
    seen?.waiting && "The graph is paused here, waiting for a person.",
    routerFor(c, step) && `Router after this node: ${routerFor(c, step)}`,
  ].filter(Boolean).join("\n");
};

/** Qwen can't open files, so it is handed the node's script and the scripts that one uses. */
const codeOf = (c: Company, step: number) => {
  const script = c.scripts[c.path[step].node];
  const own = script ? [script.file, ...script.uses.map((u) => u.path)] : [];
  const shown = own.filter((f) => c.files[f]).map((f) => `--- ${f}\n${c.files[f]}`).join("\n");
  return `The graph:\n${c.graph.code}\n\n${shown}`.slice(0, 60_000);
};

/** Qwen's memory: the last few turns, from either model. */
const historyOf = (messages: Message[]) => messages.filter((m) => m.text).slice(-12).map((m) => m.role === "you"
  ? { role: "user", content: `[step ${m.step + 1}, node ${m.node}] ${m.text}` }
  : { role: "assistant", content: m.text });

/** Claude remembers its own turns, so it only needs what was asked of Qwen since it last answered. */
const missedBy = (messages: Message[]) => {
  let from = messages.length;
  while (from > 0 && !(messages[from - 1].role === "claude" && (messages[from - 1].who ?? "claude") === "claude")) from--;
  const turns = messages.slice(from).filter((m) => m.text).slice(-8).map((m) => `${m.role === "you" ? `Reader (on step ${m.step + 1}, node ${m.node})` : "Qwen 4"}: ${m.text}`);
  return turns.length ? `\n\nSince your last answer, the reader also asked another model, Qwen 4:\n${turns.join("\n")}` : "";
};

/** Suggested questions, built from what this step actually has. */
const suggestionsFor = (c: Company, step: number) => {
  const { node } = c.path[step];
  const seen = c.state[step];
  const fields = Object.keys(seen?.changed ?? {});
  const script = c.scripts[node];
  if (node === "__start__") return ["What goes into the graph at the start?", "Give me the whole route in plain words.", "Why use a graph instead of one big prompt?"];
  if (node === "__end__") return ["Recap what this run did.", "What could have gone differently?", "How would I describe this project in a job interview?"];
  return [
    seen?.waiting ? "What does interrupt() save here, and how does it resume?" : `What does ${node} do, in everyday words?`,
    `What would go wrong if ${node} were removed?`,
    script && `Walk me through ${script.file}.`,
    fields.length > 0 && `Why does it change ${fields.slice(0, 3).join(", ")}?`,
    (seen?.calls?.length ?? 0) > 0 && "What would this tool call be in a real company?",
    routerFor(c, step) && "How does the graph choose the next node from here?",
    "Quiz me on this node, one question at a time.",
  ].filter((q): q is string => !!q);
};

/** Just enough formatting for short answers: code blocks, `code` and **bold**. */
const Rich = ({ text }: { text: string }) => (
  <>{text.split("```").map((part, i) => i % 2
    ? <pre key={i}>{part.replace(/^\w*\n/, "")}</pre>
    : <span key={i}>{part.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((bit, j) =>
        bit.startsWith("`") && bit.length > 1 ? <code key={j}>{bit.slice(1, -1)}</code>
        : bit.startsWith("**") && bit.length > 4 ? <b key={j}>{bit.slice(2, -2)}</b> : bit)}</span>)}</>
);

export const Chat = ({ company: c, step, go, open, setOpen }: { company: Company; step: number; go: (i: number) => void; open: boolean; setOpen: (v: boolean) => void }) => {
  const key = `chat:${c.chatKey ?? c.id}`;
  const [chat, setChat] = useState<Saved>(() => load(key));
  const [draft, setDraft] = useState("");
  const [model, setModel] = useState<Model>(() => { try { return localStorage.getItem("chat-model") === "qwen" ? "qwen" : "claude"; } catch { return "claude"; } });
  useEffect(() => { try { localStorage.setItem("chat-model", model); } catch { /* not remembered */ } }, [model]);
  const [busy, setBusy] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const node = c.path[step].node;
  const served = location.protocol.startsWith("http");

  useEffect(() => save(key, chat), [key, chat]);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [chat, open]);

  const ask = async (question: string) => {
    const message = question.trim();
    if (!message || busy) return;
    const mine = new AbortController();
    stop.current = mine;
    setBusy(true);
    setDraft("");
    const at = { step, node };
    setChat((v) => ({ ...v, messages: [...v.messages, { role: "you", text: message, ...at }, { role: "claude", who: model, text: "", ...at }] }));
    // Writes only while this question is still the current one, so a cleared chat stays cleared.
    const update = (answer: string, session?: string) => stop.current === mine && setChat((v) => ({
      session: session ?? v.session,
      messages: [...v.messages.slice(0, -1), { role: "claude", who: model, text: answer, ...at }],
    }));
    let answer = "";
    try {
      const res = await fetch(CHAT_URL, {
        method: "POST", headers: { "content-type": "application/json" }, signal: mine.signal,
        body: JSON.stringify(model === "qwen"
          ? { model, company: c.id, message, context: `${contextOf(c, step)}\n\n${codeOf(c, step)}`, history: historyOf(chat.messages) }
          : { model, company: c.id, message, context: contextOf(c, step) + missedBy(chat.messages), session: chat.session }),
      });
      if (!res.ok) throw new Error(res.status === 404 || res.status === 501 ? `This tab is on ${location.host}, which is not the chat server. Run \`npm run chat\`, then open http://127.0.0.1:4600/${location.pathname.split("/").slice(-2).join("/")}` : `The chat server said ${res.status}.`);
      const session = res.headers.get("x-session") ?? undefined;
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += value;
        update(answer);
      }
      // Keep the session only if it answered, so a broken one is not resumed forever.
      update(answer, answer.includes("[Claude stopped:") ? "" : session);
    } catch (e) {
      update(mine.signal.aborted ? `${answer} [stopped]` : e instanceof TypeError ? "Can't reach the chat server. Is `npm run chat` still running?" : (e as Error).message);
    }
    if (stop.current === mine) setBusy(false);
  };

  const clear = () => {
    stop.current?.abort();
    stop.current = null;
    setBusy(false);
    setChat({ messages: [] });
  };

  if (!open) return <aside id="chat" className="shut"><button onClick={() => setOpen(true)} title="Open chat">💬 Ask {MODELS[model]}</button></aside>;

  return (
    <aside id="chat">
      <header>
        <h2>Ask</h2>
        <span className="who-pick">
          {(Object.keys(MODELS) as Model[]).map((m) => <button key={m} className={m === model ? "on" : ""} disabled={busy} onClick={() => setModel(m)}>{MODELS[m]}</button>)}
        </span>
        {chat.messages.length > 0 && <button className="size" onClick={clear}>New chat</button>}
        <button className="size" title="Hide chat" onClick={() => setOpen(false)}>⇥ Hide</button>
      </header>
      {!served ? (
        <p className="none">Chat needs the local server. In <code>portfolio/walkthrough</code> run <code>npm run chat</code>, then open the <code>http://127.0.0.1</code> link it prints.</p>
      ) : (
        <>
          <div className="log" ref={log}>
            {!chat.messages.length && <p className="none">Ask anything. {MODELS[model]} is told which step and node you are on.{model === "qwen" && " It runs on this computer, so the first answer takes a while to start."}</p>}
            {chat.messages.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                {m.role === "you" && <button className="at" title="Go to this step" onClick={() => go(m.step)}>step {m.step + 1} · {label(m.node)}</button>}
                {m.role === "claude" && <span className="by">{MODELS[m.who ?? "claude"]}</span>}
                <div>{m.text ? <Rich text={m.text} /> : <span className="wait">{busy ? "Thinking…" : "No answer."}</span>}</div>
              </div>
            ))}
          </div>
          <div className="ask">
            <div className="chips">{suggestionsFor(c, step).map((q) => <button key={q} disabled={busy} onClick={() => ask(q)}>{q}</button>)}</div>
            <div className="here">You're on step {step + 1} · <b>{label(node)}</b></div>
            <textarea rows={3} value={draft} placeholder={`Ask ${MODELS[model]} about ${label(node)}…`}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(draft); } }} />
            {busy ? <button onClick={() => stop.current?.abort()}>■ Stop</button> : <button disabled={!draft.trim()} onClick={() => ask(draft)}>Send</button>}
          </div>
        </>
      )}
    </aside>
  );
};
