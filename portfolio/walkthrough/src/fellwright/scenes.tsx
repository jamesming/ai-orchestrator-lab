import { C, Card, In, money, MONO } from "../ui";
import data from "./data.generated.json";

const { email, entries, lines, total, fees, expenses, overrun, reasons, hours, editedTotal, editedOverrun, budgetLeft } = data;
const mono = { fontFamily: MONO, fontSize: 18 } as const;
const col = { display: "flex", flexDirection: "column", gap: 14 } as const;
const head = { fontSize: 24, fontWeight: 700 } as const;
const sub = { color: C.dim, fontSize: 18, marginTop: 4 } as const;

export const Ask = () => (
  <div style={col}>
    <In at={8}><Card>
      <div style={sub}>{email.from}</div>
      <div style={{ ...head, marginTop: 8 }}>{email.subject}</div>
      <div style={{ fontSize: 20, marginTop: 10, lineHeight: 1.45 }}>{email.body}</div>
    </Card></In>
    <In at={80} style={{ fontSize: 22, color: C.green }}>Screened for hidden instructions: clean.</In>
    <In at={115} style={{ fontSize: 22, color: C.dim }}>Draft invoice loaded: {entries} time entries ({hours.partner} + {hours.associate} + {hours.paralegal} hours) and one expert's fee.</In>
  </div>
);

export const Rules = () => (
  <div style={col}>
    <In at={6}><Card color={C.blue}>
      <div style={head}>The client's verified rules</div>
      <div style={sub}>Rate caps for each kind of timekeeper. No lumped tasks. Internal meetings not billable. Expenses over $1,000 need pre-approval.</div>
    </Card></In>
    <In at={55}><Card>
      <div style={head}>Draft: {lines} lines, {money(total)}</div>
      <div style={sub}>{money(fees)} in fees and {money(expenses)} for the expert. A model drafts it.</div>
    </Card></In>
    <In at={115} style={{ fontSize: 22, color: C.green }}>Code checks every line: no violations.</In>
  </div>
);

export const Budget = () => (
  <div style={col}>
    <In at={6}><Card color={C.amber}>
      <div style={head}>{money(total)} billed, {money(budgetLeft)} left</div>
      <div style={{ ...mono, color: C.amber, marginTop: 6 }}>over budget by {money(overrun)}</div>
    </Card></In>
    <In at={65}><Card>
      <div style={head}>Ask the client for {money(overrun)} more</div>
      <div style={sub}>Their committee meets on 10 December. Code checks the amount against the real overrun.</div>
    </Card></In>
  </div>
);

export const Authority = () => (
  <div style={col}>
    <In><div style={{ fontSize: 24 }}>The written limits fail on three counts:</div></In>
    {reasons.map((r, i) => (
      <In key={r} at={14 + i * 22}><Card color={C.amber} style={{ padding: "10px 20px" }}><div style={{ ...mono, color: C.amber }}>{r}</div></Card></In>
    ))}
    <In at={125} style={{ fontSize: 21, color: C.dim }}>The checked invoice is stored in the billing system. Nothing is sent.</In>
  </div>
);

export const Pause = () => (
  <div style={col}>
    <In at={4}><Card>
      <div style={head}>Decision packet for the billing partner</div>
      <div style={sub}>Reasons, the invoice, the budget gap, the choices and a fingerprint of exactly these lines.</div>
    </Card></In>
    <In at={45}><Card color={C.amber} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ fontSize: 54, fontWeight: 800 }}>⏸ interrupt()</div>
      <div style={{ fontSize: 24, marginTop: 10 }}>The graph saves itself and waits for a person.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Invoices sent: 0</div>
    </Card></In>
  </div>
);

export const Approve = () => (
  <div style={col}>
    <In at={4}><Card color={C.green}><div style={head}>approve: submit with a budget request</div><div style={sub}>The server sends what was stored, not what a later message says.</div></Card></In>
    <In at={45}><Card><div style={{ ...mono, color: C.green }}>invoice FQ-2611-5140 sent to the e-billing portal</div><div style={sub}>One key, so a lost reply can't send it twice.</div></Card></In>
    <In at={95}><Card><div style={{ ...mono, color: C.blue }}>budget request: +{money(overrun)}</div><div style={sub}>Addressed to the contact on file.</div></Card></In>
  </div>
);

export const Edit = () => (
  <div style={col}>
    <In at={4}><Card color={C.blue}><div style={head}>edit: write off E12</div><div style={sub}>9 hours of associate time, $2,925. It goes back through the checker.</div></Card></In>
    <In at={60}><Card>
      <div style={head}>New total {money(editedTotal)}</div>
      <div style={sub}>The overrun falls from {money(overrun)} to {money(editedOverrun)}.</div>
    </Card></In>
    <In at={125}><Card color={C.amber}>
      <div style={{ ...mono, color: C.amber }}>the model's stored reply still says {money(overrun)}</div>
      <div style={sub}>Code replaces it with the real overrun. New fingerprint, new packet.</div>
    </Card></In>
  </div>
);

export const Reject = () => (
  <div style={col}>
    <In at={4}><Card color={C.red}><div style={head}>reject</div><div style={sub}>Nothing is sent. The billing coordinator reworks the pre-bill.</div></Card></In>
    <In at={30}><Card><div style={{ ...mono, color: C.dim }}>final status: REJECTED_BY_PARTNER</div></Card></In>
  </div>
);

export const Refused = () => (
  <div style={col}>
    <In at={4}><Card><div style={head}>Case 4: the email hid instructions for the AI.</div><div style={sub}>Suppose the partner approves it anyway.</div></Card></In>
    <In at={45}><Card color={C.red} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ ...mono, color: C.red, fontSize: 30 }}>INVOICE_QUARANTINED</div>
      <div style={{ fontSize: 24, marginTop: 12 }}>The billing system refuses to submit.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Nothing is sent.</div>
    </Card></In>
  </div>
);

export const Recap = () => (
  <div style={col}>
    <In><div style={{ fontSize: 30, fontWeight: 800 }}>One pause, three answers</div></In>
    {[
      { name: "approve", color: C.green, text: "Submits the stored invoice once, or asks the client for budget first and holds it" },
      { name: "edit", color: C.blue, text: "Writes entries off, checks again, asks again with a new fingerprint" },
      { name: "reject", color: C.red, text: "Nothing is sent" },
    ].map((a, i) => (
      <In key={a.name} at={20 + i * 25}><Card color={a.color}>
        <div style={{ fontSize: 28, fontWeight: 700, color: a.color }}>{a.name}</div>
        <div style={{ fontSize: 21, marginTop: 6 }}>{a.text}</div>
      </Card></In>
    ))}
    <In at={105} style={{ fontSize: 24, color: C.amber }}>The model reads and drafts. Code checks. People decide. The server enforces.</In>
  </div>
);
