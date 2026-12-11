import { C, Card, In, MONO } from "../ui";
import data from "./data.generated.json";

const { patient, clinician, coder, question, echo, phq9, claim, suggestion, abstentions, reasons, edit, order } = data;
const mono = { fontFamily: MONO, fontSize: 18 } as const;
const col = { display: "flex", flexDirection: "column", gap: 14 } as const;
const head = { fontSize: 24, fontWeight: 700 } as const;
const sub = { color: C.dim, fontSize: 18, marginTop: 4 } as const;

export const Ask = () => (
  <div style={col}>
    <In at={8}><Card>
      <div style={sub}>{clinician.name}, before the visit</div>
      <div style={{ ...head, fontSize: 28, marginTop: 8 }}>“{question}”</div>
    </Card></In>
    <In at={45}><Card>
      <div style={head}>{patient.name} · born {patient.dob}</div>
      <div style={sub}>On the chart: {patient.problems.join(", ")}</div>
      <div style={sub}>Medicines: {patient.meds.join(", ")}</div>
    </Card></In>
  </div>
);

export const Gather = () => (
  <div style={col}>
    {[
      ["A faxed outside heart scan", `Ejection fraction ${echo.value}% on ${echo.date}`],
      ["An inhaler on the medicine list", "But no breathing test on file"],
      ["An old insurance claim", `${claim.label}, ${claim.date}`],
      ["A recent mood questionnaire", `PHQ-9 (Patient Health Questionnaire-9) score ${phq9.value} on ${phq9.date}`],
    ].map(([title, detail], i) => (
      <In key={title} at={6 + i * 28}><Card><div style={head}>{title}</div><div style={sub}>{detail}</div></Card></In>
    ))}
  </div>
);

export const Draft = () => (
  <div style={col}>
    <In at={6}><Card color={C.green}>
      <div style={sub}>Suggest</div>
      <div style={head}>{suggestion.code} · {suggestion.label}</div>
      <div style={sub}>Order: {order}</div>
    </Card></In>
    <In at={40} style={{ fontSize: 20, color: C.dim }}>Deliberately not suggested:</In>
    {abstentions.map((a, i) => (
      <In key={a.condition} at={52 + i * 30}><Card color={C.amber}>
        <div style={head}>{a.condition}</div>
        <div style={sub}>{a.why}. Instead: {a.suggestInstead}.</div>
      </Card></In>
    ))}
  </div>
);

export const Authority = () => (
  <div style={col}>
    <In><div style={{ fontSize: 24 }}>Two people must say yes, for these reasons:</div></In>
    {reasons.map((r, i) => (
      <In key={r} at={14 + i * 20}><Card color={C.amber} style={{ padding: "12px 20px" }}><div style={{ ...mono, color: C.amber }}>{r}</div></Card></In>
    ))}
  </div>
);

export const Pause = () => (
  <div style={col}>
    <In at={4}><Card>
      <div style={head}>Review packet {data.reviewId}</div>
      <div style={sub}>Suggestion, evidence lines, what was left out, and who must approve.</div>
    </Card></In>
    <In at={45}><Card color={C.amber} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ fontSize: 54, fontWeight: 800 }}>⏸ interrupt()</div>
      <div style={{ fontSize: 24, marginTop: 10 }}>The graph stops and waits for a person.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Orders: 0 · Chart changes: 0</div>
    </Card></In>
  </div>
);

export const TwoApprovals = () => (
  <div style={col}>
    <In at={4}><Card color={C.green}><div style={head}>1. {clinician.name}: approve</div><div style={sub}>One is not enough. It waits again.</div></Card></In>
    <In at={60}><Card color={C.blue}><div style={head}>2. {coder.name}: approve</div><div style={sub}>Now every required person has agreed.</div></Card></In>
    {["chart: place the order", "chart: update the problem list", "chart: sign the addendum"].map((w, i) => (
      <In key={w} at={95 + i * 22}><Card style={{ ...mono, display: "flex", justifyContent: "space-between", padding: "12px 22px" }}>
        <span>{w}</span><span style={{ color: C.green }}>✓ once</span>
      </Card></In>
    ))}
  </div>
);

export const BadEdit = () => (
  <div style={col}>
    <In at={4}><Card color={C.blue}>
      <div style={head}>What if the clinician edits instead?</div>
      <div style={{ ...mono, marginTop: 8 }}>{edit.edit.suggestions[0].code} · {edit.edit.suggestions[0].label}</div>
      <div style={sub}>Earlier approvals are cleared.</div>
    </Card></In>
    <In at={55}><Card color={C.red}>
      <div style={{ ...mono, color: C.red }}>{edit.violations[0]}</div>
      <div style={{ fontSize: 21, marginTop: 6 }}>No breathing test supports this code.</div>
    </Card></In>
    <In at={110} style={{ fontSize: 22 }}>The summary comes back showing the warning.</In>
  </div>
);

export const Refused = () => (
  <div style={col}>
    <In at={4}><Card><div style={head}>Suppose both people approve anyway.</div></Card></In>
    <In at={45}><Card color={C.red} style={{ textAlign: "center", padding: 30 }}>
      <div style={{ ...mono, color: C.red, fontSize: 30 }}>{edit.directServerCall}</div>
      <div style={{ fontSize: 24, marginTop: 12 }}>The records server checks the evidence itself and refuses.</div>
      <div style={{ fontSize: 22, color: C.green, marginTop: 8 }}>Nothing is written.</div>
    </Card></In>
  </div>
);

export const Recap = () => (
  <div style={col}>
    <In><div style={{ fontSize: 30, fontWeight: 800 }}>One pause, three answers</div></In>
    {[
      { name: "approve", color: C.green, text: "Waits for every required person, then writes" },
      { name: "edit", color: C.blue, text: "Checked again, and earlier approvals are cleared" },
      { name: "reject", color: C.red, text: "Nothing is written" },
    ].map((a, i) => (
      <In key={a.name} at={20 + i * 25}><Card color={a.color}>
        <div style={{ fontSize: 28, fontWeight: 700, color: a.color }}>{a.name}</div>
        <div style={{ fontSize: 21, marginTop: 6 }}>{a.text}</div>
      </Card></In>
    ))}
    <In at={105} style={{ fontSize: 24, color: C.amber }}>The model proposes. Code checks. People decide. The server enforces.</In>
  </div>
);
