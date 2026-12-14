// The PDFs a step's words point at, so a line from a note or a contract can be seen on its own page.
import type { StepState } from "./company";
import all from "./documents.generated.json";

/** PDF paths named in these texts, in the order they appear: the case's own papers before shared reference books. */
export function documentsIn(company: string, texts: (string | undefined)[], seen: StepState | undefined) {
  const text = [...texts, JSON.stringify([seen?.calls ?? [], seen?.changed?.evidence?.added ?? []])].join("\n");
  const found = Object.entries((all as Record<string, Record<string, string>>)[company] ?? {})
    .map(([name, file]) => ({ file, at: text.search(new RegExp(`(?<![\\w-])${name}(?![\\w-])`)), shared: /\/reference\/|\/ocg\//.test(file) }))
    .filter((d) => d.at >= 0)
    .sort((a, b) => Number(a.shared) - Number(b.shared) || a.at - b.at);
  return [...new Set(found.map((d) => d.file))];
}
