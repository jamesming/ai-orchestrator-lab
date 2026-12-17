// "How I built it": the write-up for someone deciding whether to hire the person who made this page.
// Every claim here is something the graph, the tests or the recorder do; none is a claim about the model's quality.
import type { ReactNode } from "react";

export function About({ nav }: { nav: ReactNode }) {
  return (
    <div className="shell single">
      <div className="app">
        {nav}
        <article className="prose">
          <h1>How I built it</h1>
          <p className="lede">
            Wrenfield is a chart-review assistant. Before a visit, an AI agent checks a patient’s records for overdue tests and for
            conditions the chart may support, and a doctor decides what to act on. I built it to learn how to make an agent safe enough
            to put in front of a clinician, and to build the screen that person works in. I built it with Claude Code as a pairing
            partner, step by step, so what follows is what I’d defend in a conversation.
          </p>

          <h2>The idea in one line</h2>
          <p><b>Code checks, the AI drafts, the doctor decides.</b></p>
          <table>
            <tbody>
              <tr><td>Is a test overdue?</td><td>Plain code (date arithmetic)</td></tr>
              <tr><td>What do the notes and faxes say?</td><td>Search finds them, the AI reads them</td></tr>
              <tr><td>What should we suggest?</td><td>The AI drafts it</td></tr>
              <tr><td>Is the draft backed by this patient’s records?</td><td>Plain code</td></tr>
              <tr><td>Who has to approve it?</td><td>Rules</td></tr>
              <tr><td>Is this the diagnosis?</td><td>The doctor</td></tr>
            </tbody>
          </table>

          <h2>Five decisions I’d defend</h2>
          <ol>
            <li><b>Use code for what code can do.</b> Whether a test is overdue is arithmetic, so a rule decides it. The model only reads notes and drafts suggestions, the part rules can’t do. That keeps its job small and its mistakes checkable.</li>
            <li><b>Never trust the draft.</b> Every draft goes through a checker: are the citations this patient’s own records, and does the code match the labs? If not, it goes back to the AI, up to three more tries, and then to a person. In the demo the first draft cites a guideline as if it were patient evidence, and the doctor never sees it.</li>
            <li><b>A signature covers exactly what gets written.</b> An approval signs a fingerprint of the items that would be written, and the chart server writes only the draft the graph registered with it. When the doctor approves some items and declines others, the draft is narrowed and registered again, the doctor signs the narrowed items, and the second reviewer is shown, and signs, only those. Only the doctor can narrow. If the reviewer could, the doctor’s signature would no longer match what is written.</li>
            <li><b>The server is the last line, not the graph.</b> The graph can have bugs, so the chart server re-checks every request itself. Another patient’s data, another practice’s notes, a forged signature, and even a <i>real</i> signature on a quarantined review are all refused. The “Try to break it” tab shows each one.</li>
            <li><b>Make retries safe.</b> Every write carries an idempotency key, a label for that exact request. If a reply is lost, or the worker crashes mid-write, the graph retries or resumes and the server answers “already done”. After a real crash and restart there is one order and one addendum, not two.</li>
          </ol>

          <h2>What I got wrong along the way</h2>
          <ul>
            <li><b>Items depend on each other.</b> When a doctor could keep a kidney-disease code without its combination code, the checker rejected it. So “approve each item” isn’t just a row of checkboxes.</li>
            <li><b>My shortcut skipped the gate.</b> Once a narrowed review needed no more signatures, I sent it straight to commit, even when the checker had found a problem. The server refused to write it, so nothing wrong reached the chart, but the graph should have stopped first. It now sends a draft with a problem back to a person.</li>
            <li><b>The wrong person could narrow.</b> I first let whoever signed first decide which items to keep. The rule is that the doctor decides what the second reviewer sees. There is now a test for both signing orders, and for someone who isn’t an approver at all.</li>
          </ul>

          <h2>What’s real, and what’s staged</h2>
          <p><b>Real:</b> the graph, the checker, the quarantine, the signatures, the chart server and its refusals, and the tests. This page replays recordings of real runs, with the graph lit up from the steps that ran.</p>
          <p><b>Staged:</b> the patients are synthetic. The AI’s replies are scripted, so its mistakes are known ones, and in the fax case it is scripted as not being fooled. The service that signs approvals is played by the recording script. The crash and the lost reply are switched on by a test setting. Each scenario says so on its own page.</p>

          <h2>What I’d do differently</h2>
          <ul>
            <li><b>Work out evidence reasons per item.</b> If the doctor keeps only the lab order, the coding reviewer still has to sign, because the reasons were worked out for the diagnosis that was declined.</li>
            <li><b>Replace the pattern checks.</b> The document and note checks are pattern lists. They catch this attack, not every attack. A real system needs a trained detector and a way to measure it.</li>
            <li><b>Measure the model properly.</b> I ran the five cases once against a local model. On its first draft it matched the expected diagnosis codes in all five, so the checker had nothing to catch. That is five cases run once, a smoke test and not a measurement. It is also why the bad draft on the “Try to break it” tab is scripted: that model didn’t make the mistake. Next is more cases, many runs, and a score for how often it is right.</li>
            <li><b>Use a real approval service and a real database</b> for the checkpoints, instead of a local file.</li>
          </ul>

          <h2>How the page is made</h2>
          <p>React and TypeScript, bundled into one HTML file. A recorder runs the graph and saves what happened, and the screen plays it back. The screen makes no clinical decisions of its own. The recorder fails if a story stops being true, for example if a first draft comes back clean or a quarantine stops holding, so I can’t publish a page that contradicts the graph.</p>
        </article>
      </div>
    </div>
  );
}
