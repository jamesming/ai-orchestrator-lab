import { C, Card, In, money, MONO } from "../ui";
import data from "./data.generated.json";

const { licensee, email, titles, offered, refused, rateCardTotal, fee, discountPct, counterFee, counterPct, reasons, granted } = data;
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
    <In at={115} style={{ fontSize: 22, color: C.dim }}>Read into exact fields: Germany, April 2027 to March 2029, exclusive, {titles.length} films. SVOD (subscription video on demand) only.</In>
  </div>
);

export const Rights = () => (
  <div style={col}>
    <In at={6} style={{ fontSize: 22 }}>Signed contracts are searched for each film.</In>
    {refused.map((r, i) => (
      <In key={r.title} at={45 + i * 40}><Card color={C.amber}>
        <div style={head}>{r.title}</div>
        <div style={sub}>{r.why.replace("MUSIC_NOT_CLEARED:", "A song is not cleared for Germany:")}</div>
      </Card></In>
    ))}
    <In at={130} style={{ fontSize: 22, color: C.amber }}>The rights database missed the song. The signed contract did not.</In>
  </div>
);

export const Draft = () => (
  <div style={col}>
    {offered.map((o, i) => (
      <In key={o.title} at={6 + i * 12}><Card style={{ display: "flex", justifyContent: "space-between", padding: "10px 22px", fontSize: 21 }}>
        <span>{o.title}</span><span style={mono}>{money(o.fee)}</span>
      </Card></In>
    ))}
    <In at={100}><Card color={C.green}>
      <div style={head}>Total {money(fee)}</div>
      <div style={sub}>{money(rateCardTotal)} on the price list, less {discountPct}%. Code recalculates every number.</div>
    </Card></In>
  </div>
);

export const Authority = () => (
  <div style={col}>
    <In><div style={{ fontSize: 24 }}>The written limits fail on five counts:</div></In>
    {reasons.map((r, i) => (
      <In key={r} at={14 + i * 18}><Card color={C.amber} style={{ padding: "10px 20px" }}><div style={{ ...mono, color: C.amber }}>{r}</div></Card></In>
    ))}
    <In at={125} style={{ fontSize: 21, color: C.dim }}>The checked deal is stored with the rights system. Nothing is granted.</In>
  </div>
);

export const Pause = () => (
  <div style={col}>
    <In at={4}><Card>
      <div style={head}>Decision packet for {licensee}</div>
      <div style={sub}>Reasons, films offered and not offered, the fee, and the choices.</div>
    </Card></In>
    <In at={45}><Card color={C.amber} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ fontSize: 54, fontWeight: 800 }}>⏸ interrupt()</div>
      <div style={{ fontSize: 24, marginTop: 10 }}>The graph saves itself and waits for a person.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Licenses granted: 0</div>
    </Card></In>
  </div>
);

export const Approve = () => (
  <div style={col}>
    <In at={4}><Card color={C.green}><div style={head}>approve</div><div style={sub}>The server grants what was stored, not what a later message says.</div></Card></In>
    {offered.slice(0, granted).map((o, i) => (
      <In key={o.title} at={45 + i * 10}><Card style={{ display: "flex", justifyContent: "space-between", padding: "8px 22px", fontSize: 20 }}>
        <span>{o.title}</span><span style={{ color: C.green }}>✓ granted once</span>
      </Card></In>
    ))}
  </div>
);

export const Counter = () => (
  <div style={col}>
    <In at={4}><Card color={C.blue}><div style={head}>counter_offer</div><div style={sub}>Same films at {counterPct}% off instead of {discountPct}%.</div></Card></In>
    <In at={35}><Card>
      <div style={{ fontSize: 40, fontWeight: 800 }}>{money(counterFee)}</div>
      <div style={sub}>Recorded in the log. This lesson sends no email.</div>
    </Card></In>
    <In at={100} style={{ fontSize: 24, color: C.amber }}>The graph pauses again for the next answer.</In>
  </div>
);

export const Reject = () => (
  <div style={col}>
    <In at={4}><Card color={C.red}><div style={head}>reject</div><div style={sub}>The deal ends declined.</div></Card></In>
    <In at={30}><Card><div style={{ ...mono, color: C.dim }}>final status: DEAL_DECLINED</div><div style={sub}>No license is granted.</div></Card></In>
  </div>
);

export const Refused = () => (
  <div style={col}>
    <In at={4}><Card><div style={head}>Case 4: the email hid instructions for the AI.</div><div style={sub}>Suppose a person approves it anyway.</div></Card></In>
    <In at={45}><Card color={C.red} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ ...mono, color: C.red, fontSize: 30 }}>DEAL_QUARANTINED</div>
      <div style={{ fontSize: 24, marginTop: 12 }}>The rights server refuses to grant.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Nothing is granted.</div>
    </Card></In>
  </div>
);

export const Recap = () => (
  <div style={col}>
    <In><div style={{ fontSize: 30, fontWeight: 800 }}>One pause, three answers</div></In>
    {[
      { name: "approve", color: C.green, text: "Grants the stored films, once" },
      { name: "counter_offer", color: C.blue, text: "Records the offer and waits again" },
      { name: "reject", color: C.red, text: "Nothing is granted" },
    ].map((a, i) => (
      <In key={a.name} at={20 + i * 25}><Card color={a.color}>
        <div style={{ fontSize: 28, fontWeight: 700, color: a.color }}>{a.name}</div>
        <div style={{ fontSize: 21, marginTop: 6 }}>{a.text}</div>
      </Card></In>
    ))}
    <In at={105} style={{ fontSize: 24, color: C.amber }}>The model reads and drafts. Code checks. People decide. The server enforces.</In>
  </div>
);
