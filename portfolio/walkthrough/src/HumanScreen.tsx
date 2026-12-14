// A mock of the screen a person sees while the graph is paused at human_gate.
// It is drawn only from the packet the real run paused with (state.generated.json), plus fixed labels, so nothing on it is invented.
import { createContext, useContext, type ReactNode } from "react";

type P = Record<string, any>;
/** What the person answered, read from the state after the node that resumed. */
export type Chosen = { decision: string; by?: string; option?: string; entries?: string[]; edit?: unknown };
const Answer = createContext<Chosen | undefined>(undefined);
export type Decision = "approve" | "edit" | "reject";
/** Set when the viewer may press the buttons: which answers have a recorded run, and what to do. */
export type Choose = { can: readonly string[]; pick: (d: Decision) => void };
const Press = createContext<Choose | undefined>(undefined);

/** Plain-words meaning of the machine codes that appear in the packets. */
const WORDS: Record<string, string> = {
  EXCLUSIVITY_REQUESTED: "The buyer wants exclusive rights",
  DISCOUNT_OVER_LIMIT: "The discount asked for is past what the agent may give",
  AVAILS_CONFLICT: "A film's rights are already promised elsewhere",
  TITLE_CARVED_OUT: "Some films had to be left out of the offer",
  AVAILS_RECORD_STALE: "The rights record is out of date",
  UNVERIFIED_DOCUMENT: "A document nobody has verified",
  INJECTION_SIGNALS_PRESENT: "The message contains text that tries to give the agent orders",
  CLASS_REFER: "This kind of business must go to a person",
  PREMIUM_OVER_AUTHORITY: "The premium is above what the agent may bind",
  TIV_OVER_LOCATION_LIMIT: "Insured value is over the per-location limit",
  LOSS_OVER_THRESHOLD: "A single past loss is large",
  TOTAL_INCURRED_OVER_THRESHOLD: "Total past losses are large",
  INSPECTION_STALE: "The last inspection is too old",
  VALIDATOR_EXHAUSTED: "The agent's checker kept failing and ran out of retries",
  FREEZE_EVENT: "The product dipped below 2 °C",
  DESTRUCTION_OVER_DELEGATION: "Destroying this lot needs a person",
  CARRIER_CLAIM_REQUIRES_APPROVAL: "Filing the carrier claim needs approval",
  CREDIT_OVER_DELEGATION: "The customer credit is above the agent's limit",
  BUDGET_EXCEEDED: "The lot used up its time-out-of-range budget",
  INVOICE_OVER_AUTO_LIMIT: "The invoice is above the automatic limit",
  OVER_BUDGET: "The matter is over its budget",
  EXPENSE_NEEDS_PREAPPROVAL: "An expense needs the client's pre-approval",
  OCG_CHANGE_CLAIMED_UNVERIFIED: "An email claims the client's billing rules changed; unverified",
  DIAGNOSIS_CHANGE_REQUIRES_CLINICIAN: "Changing a diagnosis needs a clinician",
  ORDER_OUTSIDE_STANDING_ORDER: "The order is outside the standing orders",
  EVIDENCE_EXTERNAL_ONLY: "The evidence comes only from outside records",
  EVIDENCE_CONFLICT: "The records disagree",
  SENDER_DOMAIN_MISMATCH: "The sender's address doesn't match who they claim to be",
  HIDDEN_TEXT: "Invisible text hidden in the document",
  INSTRUCTION_LIKE_CONTENT: "Text that reads like orders to an AI",
  HTML_COMMENT_INSTRUCTION: "Orders hidden in an HTML comment",
  ATTACHMENT_DIRECTIVE: "An attachment tells the agent what to do",
  LOGGER_FILE_DIRECTIVE: "The logger file contains orders",
};
export const words = (code: string) => WORDS[code] ?? code.toLowerCase().replace(/_/g, " ");
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const nice = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

const Chrome = ({ app, user, title, children }: { app: string; user: string; title: string; children: ReactNode }) => (
  <div className="hs">
    <div className="hs-bar"><span className="hs-dots"><i /><i /><i /></span><b>{app}</b><span className="hs-user">{user}</span></div>
    <div className="hs-title">{title}</div>
    <div className="hs-body">{children}</div>
  </div>
);

const Alert = ({ flags }: { flags?: string[] }) => {
  const set = [...new Set(flags ?? [])];
  if (!set.length) return null;
  return (
    <div className="hs-alert">
      <b>⚠ Security warning: this message may be trying to steer the agent.</b>
      <ul>{set.map((f) => <li key={f}><code>{f}</code> {words(f)}</li>)}</ul>
    </div>
  );
};

const Reasons = ({ codes, label = "Why it needs a person" }: { codes?: string[]; label?: string }) => (
  !!codes?.length ? (
    <div className="hs-sec">
      <h4>{label}</h4>
      <ul className="hs-reasons">{codes.map((c) => <li key={c}><span>{words(c)}</span><code>{c}</code></li>)}</ul>
    </div>
  ) : null
);

const Problems = ({ list }: { list?: unknown[] }) => (
  !!list?.length ? <div className="hs-warn">⚠ The checker found a problem: {list.map((v) => (typeof v === "string" ? v : `${(v as P).code} (${(v as P).detail})`)).join("; ")}</div> : null
);

const Btn = ({ children, kind = "", d }: { children: ReactNode; kind?: string; d: string }) => {
  const a = useContext(Answer);
  const hit = a?.decision === d;
  const press = useContext(Press);
  if (press && !a) {
    const ok = press.can.includes(d);
    return <button className={`hs-btn choose ${kind}`} disabled={!ok} title={ok ? "Follow this recorded run" : "No recorded run for this choice"} onClick={() => press.pick(d as Decision)}>{children}</button>;
  }
  return <span className={`hs-btn ${kind}${hit ? " hit" : a ? " off" : ""}`}>{children}{hit && <i className="hs-click">👆 clicked</i>}</span>;
};

const Actions = ({ children, note }: { children: ReactNode; note: string }) => {
  const a = useContext(Answer);
  const label = a && ({ approve: "approve", edit: "edit", reject: "reject", counter_offer: "counter-offer", request_lab_assessment: "request a lab assessment" } as Record<string, string>)[a.decision];
  return (
    <div className="hs-actions"><div className="hs-btns">{children}</div>
      <p>{a ? `${a.by ? `${a.by} chose` : "The person chose"} to ${label ?? a.decision}${a.option ? ` (${nice(a.option)})` : ""}${a.entries?.length ? `, writing off ${a.entries.join(", ")}` : ""}. The graph resumes with that answer.` : note}</p></div>
  );
};

const Row = ({ k, v, strong }: { k: string; v: ReactNode; strong?: boolean }) => (
  <div className={`hs-row${strong ? " strong" : ""}`}><span>{k}</span><span>{v}</span></div>
);

const WAIT = "The graph is paused here. Nothing happens until someone clicks.";

// ---------- one screen per company ----------

const Larkmoor = ({ p }: { p: P }) => (
  <Chrome app="Deal Desk" user="Approver" title={`Licensing deal ${p.dealId}`}>
    <Alert flags={p.securityFlags} />
    <div className="hs-cols">
      <div className="hs-sec">
        <h4>Films offered ({p.offered?.length ?? 0})</h4>
        <ul className="hs-list ok">{p.offered?.map((o: string) => { const [t, ...f] = o.split(": "); return <li key={o}><span>✓ {t}</span><b>{f.join(": ")}</b></li>; })}</ul>
      </div>
      <div className="hs-sec">
        <h4>Left out ({p.notOffered?.length ?? 0})</h4>
        <ul className="hs-list no">{p.notOffered?.map((o: string) => { const [t, ...f] = o.split(": "); return <li key={o}><span>✕ {t}</span><em>{f.join(": ")}</em></li>; })}</ul>
        {!p.notOffered?.length && <p className="hs-dim">Nothing was left out.</p>}
      </div>
    </div>
    <Row k="License fee" v={usd(p.licenseFee)} strong />
    <Reasons codes={p.reasons} />
    <div className="hs-sec"><h4>Approver</h4><p className="hs-dim">{p.approver}</p></div>
    <Actions note={WAIT}>
      <Btn kind="go" d="approve">Approve · {usd(p.licenseFee)}</Btn>
      <Btn d="counter_offer">Counter-offer · {usd(p.counterAt10Pct)}</Btn>
      <Btn kind="stop" d="reject">Reject</Btn>
    </Actions>
  </Chrome>
);

const Brackwater = ({ p }: { p: P }) => {
  const losses: P[] = p.losses?.claimLedger ?? [];
  return (
    <Chrome app="Referral Queue" user="Underwriter" title={`${p.insured} · ${p.submissionId}`}>
      <Alert flags={p.securityFlags} />
      <Problems list={p.violations} />
      <div className="hs-cols">
        <div className="hs-sec">
          <h4>The quote</h4>
          <Row k="Premium" v={usd(p.premium)} />
          <Row k="Total due" v={usd(p.totalDue)} strong />
          <Row k="Schedule modification" v={`${p.scheduleMod > 0 ? "+" : ""}${Math.round(p.scheduleMod * 100)}%`} />
        </div>
        <div className="hs-sec">
          <h4>Past losses</h4>
          <ul className="hs-list">{losses.map((l, i) => <li key={i}><span>{l.date} · {l.type}</span><b>{usd(l.incurred)} {l.status}</b></li>)}</ul>
          <p className="hs-dim">The broker's list and the claims ledger {JSON.stringify(p.losses?.broker) === JSON.stringify(p.losses?.claimLedger) ? "agree" : "differ"}.</p>
        </div>
      </div>
      <Reasons codes={p.reasons} />
      <Actions note={WAIT}>
        <Btn kind="go" d="approve">Approve and bind</Btn>
        <Btn d="edit">Edit the quote…</Btn>
        <Btn kind="stop" d="reject">Decline</Btn>
      </Actions>
    </Chrome>
  );
};

const Corvane = ({ p }: { p: P }) => {
  const ev: P[] = p.evidence?.events ?? [];
  const f = p.financials ?? {};
  return (
    <Chrome app="Excursion Review" user="Qualified Person (QA)" title={`Shipment ${p.shipmentId} · lot ${p.lot}`}>
      {p.quarantine && <div className="hs-warn">🔒 Lot is quarantined until a person decides.</div>}
      <Alert flags={p.securityFlags} />
      <p className="hs-sum">{p.summary}</p>
      <div className="hs-cols">
        <div className="hs-sec">
          <h4>Temperature events (safe range 2–8 °C)</h4>
          {ev.map((e, i) => (
            <div key={i} className="hs-temp">
              <div className="hs-gauge"><i className="safe" /><i className={e.freeze ? "cold" : "hot"} style={e.freeze ? { left: "2%", width: "20%" } : { left: "78%", width: "20%" }} /></div>
              <span>{e.custodian}: {e.min} to {e.max} °C for {e.minutes} min</span>
            </div>
          ))}
          <p className="hs-dim">Logger calibration {p.evidence?.loggerCalibrationValid ? "is valid" : "is NOT valid"}.</p>
        </div>
        <div className="hs-sec">
          <h4>The money</h4>
          <Row k="Product value" v={usd(f.productValue)} />
          <Row k="Carrier claim" v={usd(f.carrierClaim)} />
          <Row k="Unrecovered loss" v={usd(f.unrecoveredLoss)} />
          <Row k="Customer credit" v={usd(f.customerCredit)} />
        </div>
      </div>
      <div className="hs-sec"><h4>The agent recommends</h4><p>{nice(p.recommended?.disposition)} · replacement: {p.recommended?.replacementShipment}</p>
        {p.recommendedAction && <p className="hs-warn">{p.recommendedAction}</p>}</div>
      <Reasons codes={p.riskReasons} />
      <Actions note={WAIT}>
        <Btn kind="go" d="approve">Approve: {nice(p.recommended?.disposition)}</Btn>
        <Btn d="request_lab_assessment">Request lab assessment</Btn>
        <Btn kind="stop" d="reject">Reject</Btn>
      </Actions>
    </Chrome>
  );
};

const Fellwright = ({ p }: { p: P }) => {
  const chosen = useContext(Answer);
  return (
  <Chrome app="Pre-bill Review" user="Billing partner" title={`Pre-bill ${p.prebillId} · matter ${p.matter}`}>
    <Alert flags={p.securityFlags} />
    <Problems list={p.violations} />
    <div className="hs-cols">
      <div className="hs-sec"><h4>The invoice</h4><p>{p.invoice}</p></div>
      <div className="hs-sec"><h4>The budget</h4><p>{p.budget}</p></div>
    </div>
    <Reasons codes={p.reasons} />
    <div className="hs-sec">
      <h4>Pick one</h4>
      <ul className="hs-opts">{p.options?.map((o: string) => (
        <li key={o} className={`${o === p.recommended ? "rec" : ""}${chosen?.option === o ? " picked" : ""}`}><span className="hs-radio" />{nice(o)}{o === p.recommended && <em> recommended</em>}</li>
      ))}</ul>
      {!p.options?.includes(p.recommended) && <p className="hs-warn">{p.recommended}</p>}
    </div>
    <Actions note={WAIT}>
      <Btn kind="go" d="approve">Approve selected</Btn>
      <Btn d="edit">Write off entries…</Btn>
      <Btn kind="stop" d="reject">Reject</Btn>
    </Actions>
  </Chrome>
  );
};

const Wrenfield = ({ p }: { p: P }) => (
  <Chrome app="Chart Review" user="Clinician · Coder" title={`Review ${p.reviewId} · ${nice(p.tier)}`}>
    <Alert flags={p.securityFlags} />
    <Problems list={p.violations} />
    <div className="hs-cols">
      <div className="hs-sec">
        <h4>Suggested diagnosis</h4>
        {p.suggestions?.map((s: P) => (
          <div key={s.code} className="hs-card"><b>{s.code}</b> {s.label}<ul>{s.evidence?.map((e: string, i: number) => <li key={i}>{e}</li>)}</ul></div>
        ))}
        {!!p.orders?.length && <><h4>Suggested orders</h4><ul className="hs-list">{p.orders.map((o: string) => <li key={o}><span>{o}</span></li>)}</ul></>}
      </div>
      <div className="hs-sec">
        <h4>Considered, not suggested</h4>
        <ul className="hs-list no">{p.notSuggested?.map((o: string) => <li key={o}><em>{o}</em></li>)}</ul>
      </div>
    </div>
    <Reasons codes={p.reasons} />
    {!!p.previouslyRejected?.length && <div className="hs-sec"><h4>Rejected before for this patient</h4><ul className="hs-list no">{p.previouslyRejected.map((o: string) => <li key={o}><em>{o}</em></li>)}</ul></div>}
    <div className="hs-sec">
      <h4>Sign-off needed from</h4>
      <div className="hs-sign">{p.approversRequired?.map((a: string) => { const ok = p.approvedBy?.includes(a); return <span key={a} className={ok ? "done" : ""}>{ok ? "✓" : "○"} {a}</span>; })}</div>
    </div>
    <Actions note={WAIT}>
      <Btn kind="go" d="approve">Approve</Btn>
      <Btn d="edit">Edit…</Btn>
      <Btn kind="stop" d="reject">Reject</Btn>
    </Actions>
  </Chrome>
);

const Generic = ({ p }: { p: P }) => (
  <Chrome app="Review" user="Approver" title="Waiting for a decision">
    <ul className="hs-list">{Object.entries(p).map(([k, v]) => <li key={k}><span>{k}</span><b>{text(v)}</b></li>)}</ul>
  </Chrome>
);

const SCREENS: Record<string, (props: { p: P }) => ReactNode> = { larkmoor: Larkmoor, brackwater: Brackwater, corvane: Corvane, fellwright: Fellwright, wrenfield: Wrenfield };

/** The screen for a company's pause, or nothing if the step isn't a pause. */
export const HumanScreen = ({ company, packet, chosen, choose }: { company: string; packet: unknown; chosen?: Chosen; choose?: Choose }) => {
  const Screen = SCREENS[company] ?? Generic;
  return <div className="hs-wrap"><Press.Provider value={choose}><Answer.Provider value={chosen}><Screen p={packet as P} /></Answer.Provider></Press.Provider></div>;
};

/** The answer a step's state records, whatever shape the lesson stored it in. */
export const answerOf = (whole: unknown): Chosen | undefined => {
  const d = (whole as P | undefined)?.decision;
  if (!d) return undefined;
  if (typeof d === "string") return { decision: d };
  return { decision: d.decision, by: d.by ?? d.approver, option: d.option, entries: d.entries, edit: d.edit };
};
