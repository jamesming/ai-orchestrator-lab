// Another test case on a company's graph. The steps are the route its recorded run really took; only the words are written by hand.
import type { Company, Step } from "./company";

export type Words = { say: string; what: string; why: string; out: string; who?: string; proof?: string };
export type Told = Record<string, Words>;
type Own = Partial<Record<string, Partial<Words>>>;

/**
 * `usual` words each node; `own` words what this case does differently. A second visit to a node can have its own words
 * under "node#2". A recorded step with no words stops the page, so nothing is shown unexplained.
 */
export const tell = (saved: { steps: unknown[] }, usual: Record<string, Words & { who: string }>, own: Own): Step[] => {
  const seen: Record<string, number> = {};
  return saved.steps.map((s: any) => {
    const node: string = s?.node ?? "__start__";
    const visit = (seen[node] = (seen[node] ?? 0) + 1);
    const words: Partial<Words> = { ...usual[node], ...own[node], ...own[`${node}#${visit}`] };
    if (!words.say || !words.who) throw new Error(`no words for ${node}`);
    return { node, proof: "log", frames: 60, ...words } as Step;
  });
};

/** The case buttons. Case 3 is the walk the page opens with. */
export const caseLinks = (labels: Record<number, string>, on: number) =>
  [1, 2, 3, 4, 5].map((n) => ({ label: `Case ${n} · ${labels[n]}`, href: n === 3 ? "?" : `?case=${n}`, on: n === on }));

/** The main walk's company, showing another case. */
export const otherCase = (base: Company, n: number, labels: Record<number, string>, own: Pick<Company, "path" | "evidence" | "state" | "pictures">): Company => ({
  ...base,
  ...own,
  chatKey: `${base.id}-case${n}`,
  cases: caseLinks(labels, n),
  noStory: true,
  intake: undefined,
  brand: `${base.brand} · Case ${n}: ${labels[n]}`,
});

// ---------- "Explain it like I'm five" ----------
/** One line per step, in order. A missing or extra line stops the page, so the lines can't silently slide onto other steps. */
export const withKid = (path: Step[], lines: string[]): Step[] => {
  if (lines.length !== path.length) throw new Error(`the child's version has ${lines.length} lines, the walk has ${path.length} steps`);
  return path.map((s, i) => ({ ...s, kid: lines[i] }));
};
/** For a recorded route: one line per node, with this case's own where it differs ("node#2" for a second visit). */
export const kidByNode = (path: Step[], usual: Record<string, string>, own: Record<string, string>): Step[] => {
  const seen: Record<string, number> = {};
  return path.map((s) => {
    const visit = (seen[s.node] = (seen[s.node] ?? 0) + 1);
    const kid = own[`${s.node}#${visit}`] ?? own[s.node] ?? usual[s.node];
    if (!kid) throw new Error(`no child's version for ${s.node}`);
    return { ...s, kid };
  });
};
