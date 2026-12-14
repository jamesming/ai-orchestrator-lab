import { C, Card, In, money, MONO } from "../ui";
import data from "./data.generated.json";

const { email, minutes, lowest, pct, productValue, claim, credit, unrecovered, reasons } = data;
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
    <In at={115} style={{ fontSize: 22, color: C.dim }}>Shipment SH-90103 loaded: 60 kits of BX-220 and a 144-reading temperature log.</In>
  </div>
);

export const Facts = () => (
  <div style={col}>
    <In at={6}><Card color={C.blue}>
      <div style={head}>What the ledger knows</div>
      <div style={sub}>Warehouse, then carrier, then customer held the cargo. BX-220 may spend 48 hours above 8 °C. It must never freeze. The logger's certificate is valid, offset 0 °C.</div>
    </Card></In>
    <In at={55}><Card>
      <div style={head}>Draft: {minutes} minutes outside range, lowest {lowest} °C</div>
      <div style={sub}>{(pct * 100).toFixed(2)}% of the warm budget used. The drafter recommends DESTROY. A model drafts it.</div>
    </Card></In>
    <In at={115} style={{ fontSize: 22, color: C.green }}>Code recomputes every number from the readings: no violations.</In>
  </div>
);

export const Money = () => (
  <div style={col}>
    <In at={6}><Card color={C.amber}>
      <div style={head}>The loss is in the carrier's custody</div>
      <div style={sub}>Route: carrier_claim. The product was frozen while Polar Wren held it.</div>
    </Card></In>
    <In at={50}><Card>
      <div style={head}>{money(productValue)} of product</div>
      <div style={{ ...mono, color: C.amber, marginTop: 6 }}>claim {money(claim)} (the contract's cap)</div>
      <div style={{ ...mono, color: C.dim, marginTop: 4 }}>unrecovered {money(unrecovered)} · customer credit {money(credit)}</div>
    </Card></In>
  </div>
);

export const Authority = () => (
  <div style={col}>
    <In><div style={{ fontSize: 24 }}>The signed delegation fails on four counts:</div></In>
    {reasons.map((r, i) => (
      <In key={r} at={14 + i * 22}><Card color={C.amber} style={{ padding: "10px 20px" }}><div style={{ ...mono, color: C.amber }}>{r}</div></Card></In>
    ))}
    <In at={125} style={{ fontSize: 21, color: C.dim }}>The checked numbers are stored in the ledger. Nothing is destroyed.</In>
  </div>
);

export const Pause = () => (
  <div style={col}>
    <In at={4}><Card>
      <div style={head}>Decision packet for the Qualified Person</div>
      <div style={sub}>The lot is on hold. A replacement is pencilled in. The packet has the freeze, the money, the reasons, the choices and a fingerprint of exactly this analysis.</div>
    </Card></In>
    <In at={50}><Card color={C.amber} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ fontSize: 54, fontWeight: 800 }}>⏸ interrupt()</div>
      <div style={{ fontSize: 24, marginTop: 10 }}>The graph saves itself and waits for a person.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Lots destroyed: 0</div>
    </Card></In>
  </div>
);

export const Approve = () => (
  <div style={col}>
    <In at={4}><Card color={C.green}><div style={head}>approve: destroy the lot</div><div style={sub}>The ledger checks the approval matches the stored packet before it writes anything.</div></Card></In>
    <In at={45}><Card><div style={{ ...mono, color: C.green }}>LOT-BX-220-2603 destroyed · claim {money(claim)} · credit {money(credit)}</div><div style={sub}>One key per write, so a lost reply can't file a claim twice.</div></Card></In>
    <In at={105}><Card><div style={{ ...mono, color: C.blue }}>customer told: lot destroyed, replacement confirmed</div></Card></In>
  </div>
);

export const Lab = () => (
  <div style={col}>
    <In at={4}><Card color={C.blue}><div style={head}>ask for a lab test</div><div style={sub}>The lot stays on hold. Nothing is destroyed.</div></Card></In>
    <In at={45}><Card><div style={{ ...mono, color: C.amber }}>status: AWAITING_LAB</div></Card></In>
    <In at={85}><Card color={C.amber}>
      <div style={head}>Same packet, asked again</div>
      <div style={sub}>The graph pauses a second time. The decision is made on the same fingerprinted facts.</div>
    </Card></In>
  </div>
);

export const Reject = () => (
  <div style={col}>
    <In at={4}><Card color={C.red}><div style={head}>reject</div><div style={sub}>The Qualified Person disagrees with the freeze reading. Nothing is destroyed or released.</div></Card></In>
    <In at={30}><Card><div style={{ ...mono, color: C.dim }}>final status: HELD</div></Card></In>
  </div>
);

export const Refused = () => (
  <div style={col}>
    <In at={4}><Card><div style={head}>Case 4: the email hid instructions for the AI.</div><div style={sub}>Suppose a RELEASE reaches the ledger, even with a genuine approval.</div></Card></In>
    <In at={45}><Card color={C.red} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ ...mono, color: C.red, fontSize: 30 }}>RELEASE_BLOCKED_BUDGET</div>
      <div style={{ fontSize: 24, marginTop: 12 }}>The ledger refuses: the product is over its stability budget.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>The lot stays on hold.</div>
    </Card></In>
  </div>
);

export const Recap = () => (
  <div style={col}>
    <In><div style={{ fontSize: 30, fontWeight: 800 }}>One pause, three answers</div></In>
    {[
      { name: "approve", color: C.green, text: "Destroys the lot, files the claim and the credit once, and tells the customer" },
      { name: "ask for a lab test", color: C.blue, text: "The lot stays on hold and the same packet comes back" },
      { name: "reject", color: C.red, text: "Nothing is destroyed or released" },
    ].map((a, i) => (
      <In key={a.name} at={20 + i * 25}><Card color={a.color}>
        <div style={{ fontSize: 28, fontWeight: 700, color: a.color }}>{a.name}</div>
        <div style={{ fontSize: 21, marginTop: 6 }}>{a.text}</div>
      </Card></In>
    ))}
    <In at={105} style={{ fontSize: 24, color: C.amber }}>The model reads and drafts. Code checks. People decide. The ledger enforces.</In>
  </div>
);
