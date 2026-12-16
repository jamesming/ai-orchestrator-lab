// The "Where RAG fits" band: one line when closed, the whole note when opened. Same shape as "Your job as the developer".
import type { Company } from "./company";
import { ragFor, STAGES, type RagKind } from "./rag";

// build-page.mjs sets these two. A page built without them (the Remotion studio) falls back to a plain relative link to the file.
declare const __PORTFOLIO_ROOT__: string | undefined;
declare const __PRUNING_URL__: string | undefined;
/** A link that opens a Markdown file in My Pruning App's viewer: the app opens the folder at `root`+`folder`, then the file. */
const inPruningApp = (folder: string, file: string, fallback: string) =>
  typeof __PORTFOLIO_ROOT__ === "undefined" || typeof __PRUNING_URL__ === "undefined"
    ? fallback
    : `${__PRUNING_URL__}/?root=${encodeURIComponent(__PORTFOLIO_ROOT__)}&path=${encodeURIComponent(folder)}&open=${encodeURIComponent(file)}`;

export const KIND: Record<RagKind, { label: string; color: string; meaning: string }> = {
  built: { label: "Built here", color: "#34d399", meaning: "This lesson really does this at this node." },
  fit: { label: "Would fit here", color: "#fbbf24", meaning: "The lesson doesn't retrieve here. This is where RAG would plug in: a design, not working code." },
  not: { label: "Not RAG", color: "#8ea0c4", meaning: "Code and records decide here, on purpose." },
};

export function RagTask({ c, step, picture }: { c: Company; step: number; picture: () => void }) {
  const node = c.path[step].node;
  const r = ragFor(c.rag!, node);
  const k = KIND[r.kind];
  const on = new Set(r.stages ?? []);
  return (
    <div className="ragbody">
      <p className="ragline" title={`${k.meaning} Open ⤢ for the pipeline, what to watch for, and a line to say in an interview.`}><b className="ragtag" style={{ color: k.color, borderColor: k.color }}>{k.label}</b> {r.line}</p>
      <div className="more">
        <p className="ragmeaning"><b style={{ color: k.color }}>{k.label}.</b> {k.meaning}</p>
        <h4>Where this node sits in the RAG pipeline</h4>
        <p className="dim">The first three (dashed) happen once, before any question. The rest happen for every question.</p>
        <ol className="stages">
          {STAGES.map((s) => (
            <li key={s.id} className={`${on.has(s.id) ? "on" : ""}${s.phase === "before" ? " before" : ""}`} style={on.has(s.id) ? { background: k.color + "33", borderColor: k.color } : undefined}>
              <b>{s.name}</b><span>{s.hint}</span>
            </li>
          ))}
        </ol>
        {!on.size && <p className="dim">No stage is highlighted because this node is not a retrieval step.</p>}
        {r.what && <><h4>{r.kind === "fit" ? "Where RAG would plug in" : "What happens here"}</h4>{r.what.map((t) => <p key={t}>{t}</p>)}</>}
        {r.watch && <><h4>What to watch</h4><ul>{r.watch.map((t) => <li key={t}>{t}</li>)}</ul></>}
        {r.say && <><h4>Say it in an interview</h4><p className="say">“{r.say}”</p></>}
        <h4>This company, in short</h4>
        <p>{c.rag!.about}</p>
        <h4>More</h4>
        <p>
          <button className="copy choose" onClick={picture}>Show the RAG picture</button>{" "}
          <a href={inPruningApp("", "LEARN-RAG.md", "../LEARN-RAG.md")} target="_blank" rel="noreferrer">LEARN-RAG.md ↗</a>{" "}
          <a href={inPruningApp("/rag-lab", "README.md", "../rag-lab/README.md")} target="_blank" rel="noreferrer">rag-lab README (scripts to run in a terminal) ↗</a>
          {r.demo && <>{" "}<a href={r.demo.href} target="_blank" rel="noreferrer"><b>{r.demo.label} ↗</b></a></>}
        </p>
      </div>
    </div>
  );
}
