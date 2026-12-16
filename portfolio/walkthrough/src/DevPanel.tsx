// The "Your job as the developer" band: one line when closed, the whole task when opened.
import { useState } from "react";
import type { Company } from "./company";
import { devFor, field, filesFor, promptFor, wiring, withFiles } from "./dev";

const CopyPrompt = ({ text }: { text: string }) => {
  const [done, setDone] = useState("");
  const copy = () => navigator.clipboard.writeText(text).then(() => setDone("Copied ✓"), () => setDone("Select the text and copy it"));
  return <button className="copy choose" onClick={() => { copy(); setTimeout(() => setDone(""), 2500); }}>{done || "Copy prompt"}</button>;
};

const List = ({ items }: { items: string[] }) => <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>;

export function DevTask({ c, step }: { c: Company; step: number }) {
  const s = c.path[step];
  const d = devFor(c.dev!, s);
  const seen = c.state[step];
  const changed = Object.keys(seen?.changed ?? {}).filter((k) => k !== "log");
  const calls = [...new Set((seen?.calls ?? []).map((x) => x.tool))];
  const names = Object.keys(d.out);
  const { from, to } = wiring(c, s.node);
  const script = d.script ? undefined : c.scripts[s.node];
  const file = d.script ?? script?.file;
  // Only a graph node returns fields and is wired in; the start, the end and a script are not.
  const isNode = !d.script && s.node !== "__start__" && s.node !== "__end__";
  const prompt = promptFor(c, c.dev!.about, s.node, d);
  const files = filesFor(c, s.node, d);
  return (
    <div className="devbody">
      <p className="job">{d.job}</p>
      <p className="brief">
        {isNode && <>Writes: <code>{names.join(", ") || "only the log"}</code>. </>}
        {file && <>File: <code>{file}</code>. </>}Open ⤢ for the steps, the data and a prompt for your coding assistant.
      </p>
      <div className="more">
        <h4>What you do</h4>
        <ol>{d.do.map((x) => <li key={x}>{x}</li>)}</ol>
        <h4>Where the data comes from</h4>
        <List items={d.read} />
        {d.in && <p>State you read: <code>{d.in.split(" ").join(", ")}</code></p>}
        <h4>State you update, and how</h4>
        {names.length ? (
          <table>
            <tbody>
              <tr><th>Field</th><th>How it's saved</th><th>What goes in it</th></tr>
              {names.map((n) => <tr key={n}><td><code>{n}</code></td><td>{field(c, n).mode}</td><td>{d.out[n]}</td></tr>)}
            </tbody>
          </table>
        ) : <p>No fields of its own.</p>}
        {isNode && <p>Also add one line to <code>log</code> (add to the list: return only the new line). You return these fields from the function; you never change <code>state</code> directly.</p>}
        <h4>{d.script ? "Where the graph goes" : "Connecting it in the graph"}</h4>
        <p>{!d.script && from.length ? <>Runs after <code>{from.join(", ")}</code>. </> : null}{!d.script && to.length ? <>Then <code>{to.join(", ")}</code>. </> : null}{d.next}</p>
        <h4>Rules to keep</h4>
        <List items={d.rules} />
        <h4>How you know it works</h4>
        <p>Write a test that checks: {d.test}</p>
        {(changed.length > 0 || calls.length > 0 || s.out) && (
          <>
            <h4>At this step of this case</h4>
            {s.out && <p>Expected result: {s.out}</p>}
            {changed.length > 0 && <p>The recorded run changed: <code>{changed.join(", ")}</code></p>}
            {calls.length > 0 && <p>It called: <code>{calls.join(", ")}</code></p>}
          </>
        )}
        <h4>Prompt for your coding assistant <CopyPrompt text={withFiles(c, prompt, files)} /></h4>
        {files.length > 0 && <p>Copy prompt also adds the contents of {files.length === 1 ? "this file" : `these ${files.length} files`} under it: <code>{files.join(", ")}</code></p>}
        <pre>{prompt}</pre>
      </div>
    </div>
  );
}
