// "Try the search": a company's live search panel, opened over the step page in a frame.
// The panel is a local server (`npm run search:panel`, one for all five companies), so this checks it is running and says how to start it if not.
import { useCallback, useEffect, useState } from "react";

export type SearchPanelInfo = { origin: string; company: string; case: number; start: string };

/** The panel for one company's test case. `needs` is what has to be running besides the panel itself. */
export const searchPanelFor = (company: string, n: number, needs = "docker start rag-lab-qdrant"): SearchPanelInfo => ({
  origin: "http://127.0.0.1:4710", company, case: n,
  start: ["cd ~/Documents/ai-orchestrator-lab", needs, "npm run search:panel"].filter(Boolean).join("\n"),
});

export const SearchPanel = ({ info, open, close }: { info: SearchPanelInfo; open: boolean; close: () => void }) => {
  const [state, setState] = useState<"checking" | "up" | "down">("checking");
  const check = useCallback(() => {
    fetch(info.origin, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(4000) }).then(() => setState("up"), () => setState("down"));
  }, [info.origin]);
  useEffect(() => { if (open && state !== "up") check(); }, [open, state, check]);

  // Esc pressed inside the frame never reaches this page, so the panel sends a message instead.
  useEffect(() => {
    const heard = (e: MessageEvent) => { if (e.origin === info.origin && e.data === "search-panel:close") close(); };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, [info.origin, close]);

  if (!open && state !== "up") return null;
  const url = `${info.origin}/?company=${info.company}&case=${info.case}`;
  // Once loaded, the frame stays mounted while hidden, so closing doesn't throw away what you searched for.
  return (
    <div className="searchpanel" hidden={!open} role="dialog" aria-label="Try the search">
      <header>
        <h2>Try the search · live</h2>
        {state === "up" && <a href={url} target="_blank" rel="noreferrer">Open in a new tab ↗</a>}
        <button className="choose" onClick={close}>✕ Close (Esc)</button>
      </header>
      {state === "up" && <iframe title="Search panel" src={url} />}
      {state === "checking" && <p className="note">Looking for the search panel…</p>}
      {state === "down" && (
        <div className="note">
          <p><b>The search panel isn't running.</b> In a terminal, run:</p>
          <pre>{info.start}</pre>
          <button className="choose" onClick={() => { setState("checking"); check(); }}>Try again</button>
        </div>
      )}
    </div>
  );
};
