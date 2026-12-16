// node renumber-diffs.mjs <lesson.md> <company>: rewrites every ```diff hunk header in the lesson so its start line matches the file as the lesson
// has built it so far (the same replay replay-lesson.mjs does). Run after inserting lines into a file that later diffs also change.
// It finds each hunk by its context, so a hunk whose context no longer matches still throws: that is a real mistake in the lesson.
import { readFileSync, writeFileSync } from "node:fs";

export function renumber(lesson, company) {
  const files = {};
  const find = (name) => {
    if (name.startsWith("src/")) return name;
    const hits = Object.keys(files).filter((p) => p.endsWith("/" + name));
    if (hits.length !== 1) throw new Error(`${company}: "${name}" matches ${hits.length} files`);
    return hits[0];
  };
  let end = 0, out = "", fixed = 0;
  for (const m of lesson.matchAll(/^```(ts|diff)\n([\s\S]*?)^```/gm)) {
    const lead = lesson.slice(end, m.index).trim().split("\n").filter((l) => l.trim()).at(-1) ?? "";
    out += lesson.slice(end, m.index); end = m.index + m[0].length;
    const name = lead.match(/`((?:src\/)?[\w./-]+\.ts)`/)?.[1];
    const body = m[2].trimEnd();
    if (m[1] === "diff") {
      const path = find(name);
      const text = files[path].split("\n");
      const hunks = body.split("\n").reduce((acc, l) => { if (l.startsWith("@@")) acc.push({ head: l, body: [] }); else if (acc.length) acc.at(-1).body.push(l); return acc; }, []);
      let at = 0, delta = 0; const result = [], applied = [];
      for (const h of hunks) {
        const old = h.body.filter((l) => l[0] === " " || l[0] === "-").map((l) => l.slice(1));
        let s = -1;
        for (let i = at; i + old.length <= text.length; i++) if (old.every((l, j) => text[i + j] === l)) { s = i; break; }
        if (s < 0) throw new Error(`${company}: ${path}: hunk "${h.head}" (first line "${old[0]}") does not match any later line`);
        const adds = h.body.filter((l) => l[0] === "+").length;
        // Only the start lines change; the counts the author wrote stay as they were.
        const hm = h.head.match(/^@@ -(\d+)((?:,\d+)?) \+(\d+)((?:,\d+)?) @@(.*)$/);
        const head = Number(hm[1]) === s + 1 ? h.head.replace(/ \+\d+/, ` +${s + 1 + delta}`) : `@@ -${s + 1}${hm[2]} +${s + 1 + delta}${hm[4]} @@${hm[5]}`;
        if (head !== h.head) fixed++;
        result.push(head, ...h.body); delta += adds - h.body.filter((l) => l[0] === "-").length;
        applied.push(...text.slice(at, s)); 
        for (const l of h.body) { if (l[0] === "+") applied.push(l.slice(1)); else if (l[0] === " ") applied.push(l.slice(1)); }
        at = s + old.length;
      }
      applied.push(...text.slice(at));
      files[path] = applied.join("\n");
      // Keep the block byte for byte; swap only the @@ lines.
      const heads = result.filter((l) => l.startsWith("@@")); let k = 0;
      out += "```diff\n" + m[2].split("\n").map((l) => (l.startsWith("@@") ? heads[k++] : l)).join("\n") + "```";
    } else {
      if (/bottom of/i.test(lead)) { const path = find(name); files[path] = files[path] + "\n\n" + body; }
      else files[name.startsWith("src/") ? name : find(name)] = body;
      out += m[0];
    }
  }
  return { text: out + lesson.slice(end), fixed };
}

if (process.argv[1]?.endsWith("renumber-diffs.mjs") && process.argv[2]) {
  const [, , lessonPath, company] = process.argv;
  const { text, fixed } = renumber(readFileSync(lessonPath, "utf8"), company);
  writeFileSync(lessonPath, text);
  console.log(`${company}: ${fixed} hunk header(s) renumbered`);
}
