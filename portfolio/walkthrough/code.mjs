// Writes src/code.generated.json: the real source of each node, sliced from the repo, so the page shows the code that ran.
// codeMap.mjs says which function(s) to show per node and, per rule, which line to light up. Run by build-page.mjs.
// It throws if a function or an anchor can't be found, so a refactor can't leave the page quietly out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { MAP } from "./codeMap.mjs";

const SRC = new URL("../../src/", import.meta.url);
const strip = (line) => line.replace(/\/\/.*$/, "").replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/(?![*/])(?:\\.|[^/\n\\])+\/[gimsuy]*/g, "//");
const depthOf = (line) => { let d = 0, min = 0; for (const ch of strip(line)) { if ("{([".includes(ch)) d++; else if ("})]".includes(ch)) { d--; min = Math.min(min, d); } } return { net: d, min }; };

/** The lines of `function name`, `const name` or `class name`, from its first line to where it closes. */
function slice(file, name) {
  const lines = readFileSync(new URL(file, SRC), "utf8").split("\n");
  const start = lines.findIndex((l) => new RegExp(`^(export )?(async )?(function\\*? ${name}\\b|const ${name}\\b|class ${name}\\b)`).test(l));
  if (start < 0) throw new Error(`code map: ${name} not found in ${file}`);
  let depth = 0, seen = false, end = -1;
  for (let i = start; i < lines.length; i++) {
    const { net } = depthOf(lines[i]);
    if (net !== 0 || /[{([]/.test(strip(lines[i]))) seen = true;
    depth += net;
    if (seen && depth <= 0 && /[;}]\s*$|[)\]]\s*;?\s*$/.test(lines[i].trimEnd())) { end = i; break; }
  }
  if (end < 0) throw new Error(`code map: couldn't find the end of ${name} in ${file}`);
  // Comments right above it come along.
  let from = start;
  while (from > 0 && /^\s*\/\//.test(lines[from - 1])) from--;
  return { from, lines: lines.slice(from, end + 1) };
}

/** From the line holding `anchor`, to the end of its block (the closing brace, or the end of a one-line statement). */
function blockOf(text, at, anchor) {
  const first = text.findIndex((l, i) => i >= at && l.includes(anchor));
  if (first < 0) throw new Error(`code map: anchor not found: ${anchor}`);
  let depth = 0;
  for (let i = first; i < text.length; i++) {
    // "} else if (x) {" closes the block before it and opens its own: only the opening counts on the first line.
    const line = i === first ? text[i].replace(/^\s*\}/, "") : text[i];
    const { net, min } = depthOf(line);
    if (i > first && min + depth <= 0 && /^\s*\}/.test(text[i])) return [first, /\belse\b/.test(text[i]) ? i - 1 : i];
    depth += net;
    if (depth <= 0) return [first, i];
  }
  return [first, first];
}

export function writeCode() {
  const out = {};
  for (const [company, nodes] of Object.entries(MAP)) {
    out[company] = {};
    for (const [node, spec] of Object.entries(nodes)) {
      const rows = [];
      for (const [file, name] of spec.parts) {
        const { from, lines } = slice(file, name);
        if (rows.length) rows.push({ n: 0, text: "" });
        lines.forEach((text, i) => rows.push({ n: from + i + 1, text, file: i === 0 ? `src/${file}` : undefined }));
      }
      const text = rows.map((r) => r.text);
      const rules = spec.at.map((a) => a === null ? [] : (Array.isArray(a) ? a : [a]).map((x) => blockOf(text, 0, x)));
      out[company][node] = { rows, rules };
    }
  }
  writeFileSync(new URL("src/code.generated.json", import.meta.url), JSON.stringify(out) + "\n");
  return out;
}
if (process.argv[1] && import.meta.url === new URL(process.argv[1], "file://").href) writeCode();
