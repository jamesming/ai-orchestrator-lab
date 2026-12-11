import data from "./data.generated.json";
import { C, Card, In, MONO, money } from "../ui";

const { email, packet, override, patch, invalid, slot, writes, declineCalls } = data;
const big = { fontSize: 54, fontWeight: 800 } as const;
const mono = { fontFamily: MONO, fontSize: 18 } as const;
const col = { display: "flex", flexDirection: "column", gap: 14 } as const;

export const Email = () => (
  <div style={col}>
    <In at={8}>
      <Card>
        <div style={{ color: C.dim, fontSize: 18 }}>From: {email.from}</div>
        <div style={{ fontSize: 26, fontWeight: 700, margin: "8px 0 14px" }}>{email.subject}</div>
        <div style={{ whiteSpace: "pre-wrap", fontSize: 19, lineHeight: 1.45 }}>{email.body}</div>
      </Card>
    </In>
    <In at={50} style={{ color: C.dim, fontSize: 19 }}>Attached: application PDF + loss-run PDF</In>
  </div>
);

export const LookUp = () => (
  <div style={col}>
    {[
      ["Clean the text, then pull out the facts", "Broker content is data, never instructions"],
      ["Check the claims in ClaimLedger", `Broker says ${money(packet.lossCrossCheck.brokerLossRun)}, ledger says ${money(packet.lossCrossCheck.claimLedger)}: they agree`],
      ["Look up the last inspection", "Summer 2023: too old"],
      ["Hold a tentative inspector slot", `${slot.inspector} on ${slot.date}. Reversible, so no approval needed`],
    ].map(([title, sub], i) => (
      <In key={title} at={6 + i * 30}>
        <Card>
          <div style={{ fontSize: 23, fontWeight: 700 }}>{title}</div>
          <div style={{ color: C.dim, fontSize: 18, marginTop: 4 }}>{sub}</div>
        </Card>
      </In>
    ))}
  </div>
);

export const Rating = () => (
  <div style={col}>
    <Card style={mono}>
      {packet.ratingLines.map((l, i) => (
        <In key={i} at={6 + i * 14} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0" }}>
          <span>{l.coverage}{"location" in l ? ` · location ${l.location}` : ""}</span>
          <span>{money(l.amount)}</span>
        </In>
      ))}
    </Card>
    <In at={66}><div style={big}>{money(packet.premium.premium)} <span style={{ fontSize: 22, color: C.dim }}>premium</span></div></In>
    <In at={96}><Card color={C.green}><div style={{ fontSize: 23 }}>✓ Validator: 0 violations. Code checks the draft, not the model.</div></Card></In>
  </div>
);

const REASONS: Record<string, string> = {
  CLASS_REFER: "Distilleries are never automatic",
  PREMIUM_OVER_AUTHORITY: "Premium is above the automatic limit",
  TIV_OVER_LOCATION_LIMIT: "A location is worth too much",
  LOSS_OVER_THRESHOLD: "A prior loss is too large",
  TOTAL_INCURRED_OVER_THRESHOLD: "Total losses are too large",
  INSPECTION_STALE: "The last inspection is too old",
};

export const Referral = () => (
  <div style={col}>
    <In><div style={{ fontSize: 24 }}>Outside the agent's authority, for six reasons:</div></In>
    {packet.riskReasons.map((r, i) => (
      <In key={r} at={14 + i * 17}>
        <Card color={C.amber} style={{ padding: "10px 18px" }}>
          <div style={{ ...mono, color: C.amber }}>{r}</div>
          <div style={{ fontSize: 18 }}>{REASONS[r]}</div>
        </Card>
      </In>
    ))}
  </div>
);

export const Pause = () => (
  <div style={col}>
    <In at={4}>
      <Card>
        <div style={{ fontSize: 24, fontWeight: 700 }}>Decision packet → #senior-uw</div>
        <div style={{ fontSize: 19, marginTop: 8, lineHeight: 1.45 }}>{packet.summary}</div>
        <div style={{ ...mono, color: C.blue, marginTop: 10 }}>packetHash {packet.packetHash.slice(0, 12)}</div>
      </Card>
    </In>
    <In at={45}>
      <Card color={C.amber} style={{ textAlign: "center", padding: 30 }}>
        <div style={big}>⏸ interrupt()</div>
        <div style={{ fontSize: 24, marginTop: 10 }}>The graph stops and waits for a person.</div>
        <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Quotes issued: 0 · Binders issued: 0</div>
      </Card>
    </In>
  </div>
);

export const BadEdit = () => (
  <div style={col}>
    <In at={4}>
      <Card color={C.blue}>
        <div style={{ fontSize: 24, fontWeight: 700 }}>Underwriter: edit</div>
        <div style={{ fontSize: 20, marginTop: 6 }}>“{invalid.patch.note}”</div>
        <div style={{ ...mono, marginTop: 6 }}>scheduleCredits: {invalid.patch.scheduleCredits.join(", ")}</div>
      </Card>
    </In>
    <In at={55}>
      <Card color={C.red}>
        <div style={{ ...mono, color: C.red }}>{invalid.violations[0].code} · {invalid.violations[0].item}</div>
        <div style={{ fontSize: 22, marginTop: 6 }}>{invalid.violations[0].detail}</div>
      </Card>
    </In>
    <In at={105} style={{ fontSize: 22, lineHeight: 1.5 }}>
      The packet comes back with the violation.<br />
      <span style={{ color: C.amber }}>Pressing approve now only shows it again. Nothing binds.</span>
    </In>
  </div>
);

export const Override = () => (
  <div style={col}>
    <In at={4}>
      <Card color={C.blue}>
        <div style={{ fontSize: 24, fontWeight: 700 }}>Underwriter: edit, +{patch.scheduleMod * 100}%</div>
        <div style={{ fontSize: 20, marginTop: 6 }}>“{patch.reason}”</div>
        <div style={{ ...mono, marginTop: 6 }}>source {patch.source}</div>
      </Card>
    </In>
    <In at={50}>
      <div style={{ fontSize: 28, color: C.dim, textDecoration: "line-through" }}>{money(packet.premium.premium)}</div>
      <div style={big}>{money(override.premium.premium)}</div>
    </In>
    <In at={80}><div style={{ fontSize: 22 }}>Code re-rates it, and the validator passes.</div></In>
    <In at={115}>
      <Card color={C.amber}>
        <div style={{ fontSize: 23 }}>New terms, new packet. The person must approve again.</div>
        <div style={{ ...mono, color: C.blue, marginTop: 8 }}>
          {packet.packetHash.slice(0, 12)} → {override.packetHash.slice(0, 12)}
        </div>
      </Card>
    </In>
  </div>
);

export const Approve = () => (
  <div style={col}>
    <In at={4}><Card color={C.green}><div style={{ fontSize: 26, fontWeight: 700 }}>Underwriter: approve</div>
      <div style={{ fontSize: 19, marginTop: 6 }}>An approval token is signed for exactly this packet.</div></Card></In>
    {writes.map((w, i) => (
      <In key={w} at={36 + i * 26}>
        <Card style={{ ...mono, display: "flex", justifyContent: "space-between", padding: "12px 22px" }}>
          <span>{w}</span><span style={{ color: C.green }}>✓ once</span>
        </Card>
      </In>
    ))}
    <In at={145} style={{ fontSize: 22, color: C.dim }}>The server checks the token. An idempotency key stops a retry from doubling a write.</In>
  </div>
);

export const Recap = () => (
  <div style={col}>
    <In><div style={{ fontSize: 30, fontWeight: 800 }}>One pause, three answers</div></In>
    {[
      { name: "approve", color: C.green, text: "Quote, binder, inspection confirmed, broker emailed" },
      { name: "edit", color: C.blue, text: "Re-rate, validate, ask again" },
      { name: "reject", color: C.red, text: declineCalls.join(" → ") },
    ].map((a, i) => (
      <In key={a.name} at={20 + i * 25}>
        <Card color={a.color}>
          <div style={{ fontSize: 28, fontWeight: 700, color: a.color }}>{a.name}</div>
          <div style={{ fontSize: a.name === "reject" ? 17 : 21, marginTop: 6, fontFamily: a.name === "reject" ? MONO : undefined }}>{a.text}</div>
        </Card>
      </In>
    ))}
    <In at={105} style={{ fontSize: 24, color: C.amber }}>The model drafts. Code checks. A person decides.</In>
  </div>
);
