// Which PDF in a company's demo files goes with each document name that a step's log or tool results mention.
// Writes src/documents.generated.json. build-page.mjs runs it first, so a renamed or new PDF is picked up.
import { readdirSync, writeFileSync } from "node:fs";

const folder = { brackwater: "brackwater-specialty", wrenfield: "wrenfield-health", larkmoor: "larkmoor-pictures", fellwright: "fellwright-quist", corvane: "corvane-cold-chain", rookhollow: "rookhollow-ops" };

/** The names a file is known by. `file` is its path under fixtures/. */
const names = {
  brackwater: (file) => file.match(/^inbox\/[\w-]+\/attachments\/([\w-]+)\.pdf$|(AG-2026-BRK|RT-2026-CRAFT)\.pdf$/)?.slice(1).filter(Boolean),
  wrenfield: (file) => {
    const note = file.match(/-(note-\d{4})\.pdf$/)?.[1];
    const echo = file.match(/\d{4}-(\d\d)-(\d\d)-echo-report\.pdf$/);
    const guide = file.match(/guidelines\/([\w-]+)\.pdf$/)?.[1];
    const order = file.match(/(SO-\w+-\d\d)-standing-order\.pdf$/)?.[1];
    return [note, echo && `echo-${echo[1]}${echo[2]}`, guide && `guideline:${guide}`, order].filter(Boolean);
  },
  larkmoor: (file) => (file.startsWith("clm/pdf/") ? [file.slice(8, -4)] : []),
  fellwright: (file) => file.match(/^(?:ocg\/pdf|prebills)\/([\w-]+)\.pdf$|(BP-FQ-2026)\.pdf$/)?.slice(1).filter(Boolean),
  rookhollow: (file) => (file.startsWith("reference/runbooks-t-alder") ? ["RB-ALF-01", "RB-ALF-02"] : file.startsWith("reference/runbooks-t-marrow") ? ["RB-MRW-01"] : []),
  corvane: (file) => {
    if (file.startsWith("expected-outputs/")) return [];
    if (file.endsWith("SOP-QA-114-DP-CCC-2026.pdf")) return ["SOP-QA-114", "DP-CCC-2026"];
    return file.match(/^reference\/(?:calibration|carrier)\/([\w-]+)\.pdf$|^reference\/stability\/([\w-]+)-stability-summary\.pdf$/)?.slice(1).filter(Boolean);
  },
};

export function writeDocuments() {
  const all = {};
  for (const [company, dir] of Object.entries(folder)) {
    const root = new URL(`../${dir}/fixtures/`, import.meta.url);
    const found = {};
    for (const file of readdirSync(root, { recursive: true }).filter((f) => f.endsWith(".pdf")).sort())
      for (const name of names[company](file) ?? []) {
        if (found[name]) throw new Error(`${company}: two PDFs are called ${name}`);
        found[name] = `fixtures/${file}`;
      }
    all[company] = found;
  }
  writeFileSync(new URL("src/documents.generated.json", import.meta.url), JSON.stringify(all, null, 2) + "\n");
}
