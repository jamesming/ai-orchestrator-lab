// Two recorded runs side by side: what each person would be shown when the graph pauses.
import type { StepState } from "./company";

type Seen = NonNullable<StepState>;
import { words } from "./HumanScreen";

type P = Record<string, any>;
const nice = (s: unknown) => String(s ?? "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Each row is a list, so the two sides can be matched item by item. */
const ROWS: { label: string; of: (p: P, s: Seen) => string[]; show?: (v: string) => string }[] = [
  { label: "Risk tier", of: (p) => [p.tier], show: nice },
  { label: "Status", of: (_, s) => [String(s.whole?.status ?? "")], show: nice },
  { label: "Security flags", of: (p) => p.securityFlags ?? [], show: words },
  { label: "Why it needs a person", of: (p) => p.reasons ?? [], show: words },
  { label: "Who must sign off", of: (p) => p.approversRequired ?? [] },
  { label: "Suggested diagnosis", of: (p) => (p.suggestions ?? []).map((s: P) => `${s.code} ${s.label}`) },
  { label: "Suggested orders", of: (p) => p.orders ?? [] },
];

const same = (a: string[], b: string[]) => a.length === b.length && a.every((v) => b.includes(v));

export const Compare = ({ original, changed }: { original: Seen; changed: Seen }) => {
  const a = original.packet as P, b = changed.packet as P;
  const rows = ROWS.map((r) => ({ ...r, a: r.of(a, original), b: r.of(b, changed) }));
  const different = rows.filter((r) => !same(r.a, r.b)).length;
  const side = (mine: string[], other: string[], show = (v: string) => v) =>
    mine.length
      ? <ul>{mine.map((v) => <li key={v} className={other.includes(v) ? "" : "only"}>{show(v)}</li>)}</ul>
      : <span className="none">none</span>;
  return (
    <div className="compare">
      <table>
        <thead><tr><th>{different} of {rows.length} differ</th><th>Original run</th><th>“What if” run</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={same(r.a, r.b) ? "" : "diff"}>
              <th>{r.label}{same(r.a, r.b) ? <small>same</small> : <small>differs</small>}</th>
              <td>{side(r.a, r.b, r.show)}</td>
              <td>{side(r.b, r.a, r.show)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
