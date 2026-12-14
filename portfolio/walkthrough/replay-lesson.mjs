// Replays a lesson that shows later versions of a file as diffs: every ```ts block sets or extends a file,
// every ```diff block is applied to the file named in the sentence before it. The result is what a learner
// who followed the lesson in order would have on disk. Used by sync-data.mjs (Corvane) and by the check at the bottom.
import { readFileSync } from "node:fs";

/** Applies a unified diff (with its @@ headers, no file header) to text. Throws if a hunk doesn't match. */
export function applyDiff(text, diff, where = "diff") {
  const lines = text.split("\n");
  const out = [];
  let at = 0; // next line of the original not yet copied
  const hunks = diff.split("\n").reduce((acc, l) => {
    if (l.startsWith("@@")) acc.push({ head: l, body: [] });
    else if (acc.length) acc.at(-1).body.push(l);
    return acc;
  }, []);
  if (!hunks.length) throw new Error(`${where}: no hunks`);
  for (const h of hunks) {
    const m = h.head.match(/^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/);
    if (!m) throw new Error(`${where}: bad hunk header ${h.head}`);
    const start = Number(m[1]) - (Number(m[2] ?? 1) === 0 ? 0 : 1);
    if (start < at) throw new Error(`${where}: hunks overlap`);
    out.push(...lines.slice(at, start));
    at = start;
    for (const l of h.body) {
      const tag = l[0], rest = l.slice(1);
      if (tag === " " || tag === "-") {
        if (lines[at] !== rest) throw new Error(`${where}: expected "${rest}" at line ${at + 1}, found "${lines[at]}"`);
        at++;
        if (tag === " ") out.push(rest);
      } else if (tag === "+") out.push(rest);
      else if (l !== "") throw new Error(`${where}: odd diff line "${l}"`);
    }
  }
  out.push(...lines.slice(at));
  return out.join("\n");
}

/** Every file the lesson has the learner write, as it stands at the end. Keys are paths like src/corvane/graph.ts. */
export function replayLesson(lesson, company) {
  const files = {};
  const find = (name) => {
    if (name.startsWith("src/")) return name;
    const hits = Object.keys(files).filter((p) => p.endsWith("/" + name));
    if (hits.length !== 1) throw new Error(`${company}: "${name}" matches ${hits.length} files`);
    return hits[0];
  };
  let end = 0;
  for (const m of lesson.matchAll(/^```(ts|diff)\n([\s\S]*?)^```/gm)) {
    const lead = lesson.slice(end, m.index).trim().split("\n").filter((l) => l.trim()).at(-1) ?? "";
    end = m.index + m[0].length;
    const name = lead.match(/`((?:src\/)?[\w./-]+\.ts)`/)?.[1];
    if (!name) throw new Error(`${company}: no file named before the block "${m[2].slice(0, 40)}": ${lead.slice(0, 80)}`);
    const body = m[2].trimEnd();
    if (m[1] === "diff") {
      const path = find(name);
      files[path] = applyDiff(files[path], body, `${company}: ${path}`);
    } else if (/bottom of/i.test(lead)) {
      const path = find(name);
      files[path] = files[path] + "\n\n" + body;
    } else {
      files[name.startsWith("src/") ? name : find(name)] = body;
    }
  }
  return files;
}

// node replay-lesson.mjs <lesson.md> <company> <folder>: lists every replayed file that differs from the same file in <folder>.
if (process.argv[1]?.endsWith("replay-lesson.mjs") && process.argv[2]) {
  const [, , lessonPath, company, dir] = process.argv;
  const files = replayLesson(readFileSync(lessonPath, "utf8"), company);
  let bad = 0;
  for (const [p, text] of Object.entries(files)) {
    let want;
    try { want = readFileSync(`${dir}/${p.replace(`src/${company}/`, "")}`, "utf8").trimEnd(); } catch { console.log("NOT IN VERIFIED CODE:", p); bad++; continue; }
    if (want !== text.trimEnd()) { console.log("DIFFERS:", p); bad++; }
  }
  console.log(`${Object.keys(files).length} files replayed, ${bad} differ`);
}
