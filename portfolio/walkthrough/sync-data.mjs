// Builds each company's *.generated.json from its own demo files, so figures and code aren't retyped.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { replayLesson } from "./replay-lesson.mjs";
import { applyPart2 } from "./capture/part2.mjs";

const folder = { brackwater: "brackwater-specialty", wrenfield: "wrenfield-health", larkmoor: "larkmoor-pictures", fellwright: "fellwright-quist", corvane: "corvane-cold-chain" };
const reader = (company) => (p) => readFileSync(new URL(`../${folder[company]}/${p}`, import.meta.url), "utf8");
const save = (company, name, value) =>
  writeFileSync(new URL(`src/${company}/${name}.generated.json`, import.meta.url), JSON.stringify(value, null, 2) + "\n");

/** The real line or record behind each step. Every file must exist, and quotes are read from it, never typed here. */
function proofs(company) {
  const read = reader(company);
  const exists = (file) => {
    if (!existsSync(new URL(`../${folder[company]}/${file}`, import.meta.url))) throw new Error(`${company}: no evidence file ${file}`);
    return file;
  };
  const found = {};
  return {
    found,
    exists,
    add: (key, file, ...text) => (found[key] = { file: exists(file), text: text.join("\n") }),
    /** The lines of a file that contain each of these. */
    grep: (file, ...needles) =>
      needles.map((n) => {
        const line = read(file).split("\n").find((l) => l.includes(n));
        if (!line) throw new Error(`${company}: "${n}" is not in ${file}`);
        return line.trim();
      }),
    /** Lines of a file that are exactly these, so code that merely contains the words can't pass as output. */
    exact: (file, ...wanted) =>
      wanted.map((n) => {
        if (!read(file).split("\n").some((l) => l.trim() === n)) throw new Error(`${company}: no line "${n}" in ${file}`);
        return n;
      }),
    save: () => save(company, "evidence", found),
  };
}

/** Every file the lesson has you write, as of its last full version. Keys are paths like src/<company>/lib/rules.ts. */
function lessonFiles(company, lesson) {
  const files = {};
  const full = {}; // basename -> path, for later steps that say just `gate.ts`
  let end = 0, queue = [];
  for (const m of lesson.matchAll(/^```ts\n([\s\S]*?)^```/gm)) {
    const lead = lesson.slice(end, m.index).trim().split("\n").filter((l) => l.trim()).at(-1);
    end = m.index + m[0].length;
    if (lead) {
      // A line like "In `run.ts`, add this" or "replace the line ..." introduces a fragment, not a whole file.
      const fragment = /^(\*\*Do:\*\* )?in `/i.test(lead) || /replace the (`[^`]+` )?(node )?line/i.test(lead) || !/create|replace/i.test(lead);
      queue = fragment ? [] : [...lead.matchAll(/`([\w./-]+\.ts)`/g)].map((x) => x[1]);
    }
    // "Replace `commit.ts` and `send.ts`" is followed by one block each, in that order.
    const name = queue.shift();
    if (!name) continue;
    const base = name.split("/").pop();
    const path = name.startsWith("src/") ? name : full[base];
    if (!path) throw new Error(`${company}: where does ${name} live?`);
    full[base] = path;
    files[path] = m[1].trimEnd();
  }
  return files;
}

/** The project's own files that a file imports, with the names it takes from each. */
function importsOf(company, path, files) {
  const uses = [];
  for (const m of files[path].matchAll(/^import (?:type )?\{([^}]+)\} from "(\.[^"]+)\.js";/gm)) {
    const target = new URL(m[2] + ".ts", `file:///${path}`).pathname.slice(1);
    if (!files[target]) throw new Error(`${company}: ${path} imports ${target}, which the lesson never writes`);
    uses.push({ path: target, names: m[1].split(",").map((n) => n.replace(/^\s*type /, "").trim()).filter(Boolean) });
  }
  return uses;
}

/** The final graph script, the diagram generated from it, its routers and the file behind each node. */
function graph(company, { patches = [], notes = {}, finalGraph, fromProse = [], replay = false } = {}) {
  // The step pages show the core build. A "Part 2" in a lesson adds optional features and is left out.
  const lesson = reader(company)("LEARN-LANGGRAPH.md").split("\n## Part 2:")[0];
  const blocks = [...lesson.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((m) => m[1].trimEnd());

  // A lesson that shows the whole buildGraph only once, then changes it, needs graph.ts assembled by hand (finalGraph).
  // Every node and edge line in that file has to appear in the lesson, or be listed in fromProse.
  // A lesson that shows later versions as diffs (Corvane) is replayed in order instead: every file is what the learner would have on disk.
  const replayed = replay && replayLesson(lesson, company);
  const assembled = replayed ? replayed[`src/${company}/graph.ts`] : finalGraph && readFileSync(new URL(finalGraph, import.meta.url), "utf8").trimEnd();
  let code = (assembled || lesson).match(/export function buildGraph[\s\S]*?\n}(\n|$)/g).at(-1).trimEnd();
  if (assembled && !replayed) {
    const known = new Set([...lesson.split("\n").map((l) => l.trim()), ...fromProse]);
    for (const l of code.split("\n").map((x) => x.trim()))
      if (/^\.add(Node|Edge|ConditionalEdges)\(/.test(l) && !known.has(l)) throw new Error(`${company}: not in the lesson: ${l}`);
  }
  // Later lesson steps change single lines of the graph. Each patch is [line in the final block, the lesson's replacement].
  for (const [from, to] of patches) {
    if (!code.includes(from) || !lesson.includes(to.trim())) throw new Error(`${company}: stale patch ${from}`);
    code = code.replace(from, to);
  }

  const id = (s) => (s === "START" ? "__start__" : s === "END" ? "__end__" : s.replaceAll('"', ""));
  const edges = [];
  for (const line of code.split("\n")) {
    let m;
    if ((m = line.match(/\.addEdge\((\S+), (\S+)\)/))) edges.push({ from: id(m[1]), to: id(m[2]) });
    else if ((m = line.match(/\.addConditionalEdges\("(\w+)", (\w+), ([[{].*[\]}])\)/))) {
      // Array form lists the targets. Object form is { answer: target }, so the targets are the values.
      const targets = m[3].startsWith("[") ? [...m[3].matchAll(/"(\w+)"|\b(END)\b/g)] : [...m[3].matchAll(/: "(\w+)"/g)];
      for (const t of targets) edges.push({ from: m[1], to: t[1] ?? "__end__", router: m[2] });
    }
  }

  const routers = {};
  for (const name of new Set(edges.map((e) => e.router).filter(Boolean))) {
    // Either `export const name = ...;` or `export function name(...) { ... }`. The lesson's last one wins.
    const found = (replayed ? Object.values(replayed).join("\n") : lesson).match(new RegExp(`^export (const ${name} =[\\s\\S]*?;\\n|function ${name}\\([\\s\\S]*?\\n}\\n)`, "gm"));
    if (!found) throw new Error(`${company}: no router ${name}`);
    routers[name] = found.at(-1).replace("export ", "").trim();
  }

  const label = (n) => (n === "__start__" ? '(["START"])' : n === "__end__" ? '(["END"])' : `["${n}"]`);
  const names = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
  const mermaid = [
    "flowchart TD",
    ...names.map((n) => `  ${n}${label(n)}`),
    ...edges.map((e) => `  ${e.from} ${e.router ? "-.->" : "-->"} ${e.to}`),
  ].join("\n");

  // Which file each node function lives in, from the imports the lesson writes into graph.ts.
  const files = {};
  for (const m of (assembled || lesson).matchAll(/^import \{ ([^}]+) \} from "\.\/nodes\/([\w-]+)\.js";/gm))
    for (const fn of m[1].split(", ")) files[fn] = m[2];

  const written = replayed || lessonFiles(company, lesson);
  if (assembled && !replayed) written[`src/${company}/graph.ts`] = assembled;
  const scripts = {};
  for (const [, node, fn] of code.matchAll(/\.addNode\("(\w+)", (\w+)/g)) {
    const block = replayed ? replayed[`src/${company}/nodes/${files[fn]}.ts`] : blocks.filter((b) => new RegExp(`function ${fn}\\(`).test(b)).at(-1);
    if (!block || !files[fn]) throw new Error(`${company}: no code for node ${node}`);
    const file = `src/${company}/nodes/${files[fn]}.ts`;
    // Two ways of finding the file must agree.
    if (written[file] !== block) throw new Error(`${company}: ${file} doesn't match the block that defines ${fn}`);
    scripts[node] = { file, note: notes[files[fn]] ?? "", fn, uses: importsOf(company, file, written) };
  }

  save(company, "graph", { code, edges, routers, mermaid });
  save(company, "scripts", scripts);
  save(company, "files", written);
}

// ---- Brackwater ----
{
  const read = reader("brackwater");
  const json = (p) => JSON.parse(read(p));
  const lines = (p) => read(p).trim().split("\n").map((l) => JSON.parse(l));
  const c = "expected-outputs/case-03-hitl-escalation/";
  const eml = read("fixtures/inbox/case-03-hitl-escalation/message.eml").replace(/\r/g, "");
  const header = (name) => eml.match(new RegExp(`^${name}: (.*)$`, "m"))[1];
  const calls = lines(c + "tool-calls.jsonl");
  const slot = calls.find((x) => x.tool === "inspection.place_tentative_slot");
  const approved = lines(c + "if-edit-override/then-approved/tool-calls.jsonl");

  save("brackwater", "data", {
    email: {
      from: header("From"),
      subject: header("Subject"),
      body: eml.split("Content-Transfer-Encoding: 7bit\n\n")[1].split("\n--")[0].trim(),
    },
    packet: json(c + "decision-packet-SUB-2026-4103.json"),
    override: json(c + "if-edit-override/decision-packet-SUB-2026-4103.json"),
    patch: lines(c + "if-edit-override/tool-calls.jsonl")[0].patch,
    invalid: json(c + "if-edit-invalid/validator-report.json"),
    slot: { inspector: slot.inspectorId, date: slot.date },
    writes: approved.filter((x) => x.writeClass === "W3").map((x) => x.tool),
    declineCalls: lines(c + "if-rejected/tool-calls.jsonl").map((x) => x.tool).filter((t) => t !== "HUMAN_DECISION"),
  });
  graph("brackwater");

  const e = proofs("brackwater");
  // The proof is the real PDF: the sections the search found, word for word from the index built from it.
  const refChunks = readFileSync(new URL("../brackwater-specialty/fixtures/reference/index/chunks.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const ref = (id) => refChunks.find((c) => c.chunkId === id);
  e.add("clauses", "fixtures/reference/authority-grant-AG-2026-BRK.pdf", ...["AG-2026-BRK#sA", "AG-2026-BRK#sB"].map((k) => `§${ref(k).clause} (page ${ref(k).page}): ${ref(k).text.slice(0, 230)}`));
  const fx = "fixtures/case-03-hitl-escalation/";
  const application = fx + "application.pdf.txt";
  const packetFile = c + "decision-packet-SUB-2026-4103.json";
  const packet = json(packetFile);
  const after = c + "if-edit-override/then-approved/";
  const done = lines(after + "tool-calls.jsonl");
  const call = (list, tool) => list.find((x) => x.tool === tool);
  const eml3 = "fixtures/inbox/case-03-hitl-escalation/message.eml";
  const edit = c + "if-edit-override/tool-calls.jsonl";
  const invalid = c + "if-edit-invalid/validator-report.json";
  const override = c + "if-edit-override/decision-packet-SUB-2026-4103.json";
  const money = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2 });

  e.add("email", eml3, ...e.grep(eml3, "Subject:", "Client wants"));
  e.add("attachments", eml3, ...e.grep(eml3, 'filename="application', 'filename="loss-run').map((l) => l.replace("Content-Disposition: ", "")));
  e.add("clean", packetFile, `securityFlags: ${JSON.stringify(packet.securityFlags)}`);
  e.add("facts", application, ...e.grep(application, "Location 1:", "Location 2:"));
  e.add("records", packetFile, `Broker's loss run: ${money(packet.lossCrossCheck.brokerLossRun)}`,
    `ClaimLedger: ${money(packet.lossCrossCheck.claimLedger)}`);
  e.add("slot", c + "tool-calls.jsonl", JSON.stringify((({ tool, inspectorId, date }) => ({ tool, inspectorId, date }))(call(lines(c + "tool-calls.jsonl"), "inspection.place_tentative_slot"))));
  e.add("rating", packetFile, ...packet.ratingLines.map((l) => `${l.coverage}${l.location ? " " + l.location : ""}: ${money(l.amount)}`));
  e.add("valid", c + "tool-calls.jsonl", "validate_rating violations: " + JSON.stringify(call(lines(c + "tool-calls.jsonl"), "deterministic.validate_rating").violations));
  e.add("registered", c + "tool-calls.jsonl", "rating.register_submission_state", "quarantine: " + call(lines(c + "tool-calls.jsonl"), "rating.register_submission_state").quarantine);
  e.add("reasons", packetFile, packet.riskReasons.join(", "));
  e.add("packet", packetFile, packet.summary);
  e.add("newReasons", c + "if-edit-override/decision-packet-SUB-2026-4103.json", json(c + "if-edit-override/decision-packet-SUB-2026-4103.json").riskReasons.join(", "));
  e.add("nothing", c + "tool-calls.jsonl", "INTERRUPT, waiting for senior-uw", "commitmentWrites: " + call(lines(c + "tool-calls.jsonl"), "INTERRUPT").commitmentWrites);
  e.add("badEdit", invalid, "patch: " + JSON.stringify(json(invalid).patch.scheduleCredits), `note: "${json(invalid).patch.note}"`);
  e.add("wiring", invalid, json(invalid).violations[0].detail);
  const checked = call(lines(edit), "deterministic.validate_rating");
  e.add("validAfter", edit, "validate_rating violations: " + JSON.stringify(checked.violations));
  e.add("violation", invalid, json(invalid).violations[0].code, json(invalid).next);
  e.add("goodEdit", edit, `reason: "${lines(edit)[0].patch.reason}"`, `source: ${lines(edit)[0].patch.source}`);
  e.add("newPrice", override, `premium: ${money(json(override).premium.premium)}`, `total due: ${money(json(override).premium.totalDue)}`);
  e.add("newVersion", edit, call(lines(edit), "rating.register_submission_state").idempotencyKey);
  e.add("newHash", override, `old packet ${packet.packetHash.slice(0, 12)}`, `new packet ${json(override).packetHash.slice(0, 12)}`);
  e.add("approval", after + "tool-calls.jsonl", "HUMAN_DECISION: " + done[0].decision, `for packet ${done[0].packetHash.slice(0, 12)}`);
  e.add("bound", after + "policy-admin.csv", ...e.grep(after + "policy-admin.csv", "quotes,", "binders,").map((l) => l.split(",").slice(0, 2).join(" ")));
  e.add("sent", after + "tool-calls.jsonl", call(done, "comms.send_to_broker").idempotencyKey);
  e.add("posted", after + "slack-underwriting.json", json(after + "slack-underwriting.json").text);
  e.add("record", after + "policy-admin.csv", ...e.grep(after + "policy-admin.csv", "table,", "binders,"));
  const declined = c + "if-rejected/slack-underwriting.json";
  e.add("declined", declined, json(declined).text);
  e.save();
}

// ---- Wrenfield ----
{
  const read = reader("wrenfield");
  const json = (p) => JSON.parse(read(p));
  const seed = json("fixtures/seed.json");
  const kase = json("fixtures/case-03-hitl-escalation/case.json");
  const patient = seed.patients.find((p) => p.patientId === kase.input.patientId);
  const practice = seed.tenants[kase.input.tenantId];
  const lab = (name) => patient.labs.find((l) => l.name.startsWith(name));

  save("wrenfield", "data", {
    reviewId: kase.input.reviewId,
    patient: { name: patient.name, dob: patient.dob, problems: patient.problems.map((p) => p.label), meds: patient.meds },
    practice: practice.practice,
    clinician: practice.clinician,
    coder: practice.codingReviewer,
    question: json("fixtures/case-03-hitl-escalation/request.json").question,
    echo: lab("LV ejection"),
    phq9: lab("PHQ-9"),
    claim: patient.claims[0],
    suggestion: kase.expected.derivedFromRules.suggestions[0],
    abstentions: kase.expected.derivedFromRules.abstentions,
    reasons: kase.expected.tierReasons,
    edit: kase.expected.editThatAddsUnsupportedCode,
    order: kase.mockLlm.draftReview[0].orders[0].name,
  });
  graph("wrenfield", {
    patches: [['.addNode("commit_review", commitReview)', '.addNode("commit_review", commitReview, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })']],
    notes: { commit: "As of step 15. Step 16 adds test-only fault switches, not shown." },
  });

  const e = proofs("wrenfield");
  const dir = "fixtures/case-03-hitl-escalation/";
  const caseFile = dir + "case.json";
  const lessonFile = "LEARN-LANGGRAPH.md";
  const chunks = read("fixtures/corpus/chunks.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  const line = (id) => chunks.find((x) => x.chunkId.endsWith(id)).text;
  const note = "fixtures/ehr/t-jvfm/pt-1003/notes/2026-06-04-note-0604.pdf";
  const fax = "fixtures/fax/t-jvfm/pt-1003/2026-10-20-echo-report.pdf";
  const copd = "fixtures/reference/guidelines/copd-diagnosis.pdf";
  const order = "fixtures/reference/t-jvfm/SO-JVFM-01-standing-order.pdf";
  const x = kase.expected;
  const [first, second] = kase.mockLlm.investigate;
  const asked = (q) => `${q.tool}: "${q.args.query}"`;
  const claim = patient.claims[0];

  e.add("question", dir + "request.json", json(dir + "request.json").question);
  e.add("patient", "fixtures/seed.json", `${patient.name}, ${patient.patientId}`, `born ${patient.dob}, practice ${patient.tenantId}`);
  e.add("noMail", caseFile, `input has only: ${Object.keys(kase.input).join(", ")}`);
  if (kase.input.inboundDocument) throw new Error("wrenfield: case 3 now has an outside document");
  e.add("facts", "fixtures/seed.json", `${lab("LV ejection").name}: ${lab("LV ejection").value}%`, `Medicine: ${patient.meds.at(-1)}`, `Claim ${claim.date}: ${claim.code}`);
  e.add("echo", fax, line("echo-1020#impression"));
  e.add("ask1", caseFile, asked(first));
  e.add("history", note, line("note-0604#history"));
  e.add("ask2", caseFile, asked(second));
  e.add("guideline", copd, line("copd-diagnosis"));
  e.add("done", caseFile, JSON.stringify(kase.mockLlm.investigate[2]));
  e.add("conflict", note, `Note: "${line("note-0604#history").split(".")[0]}."`, `Fax: "${line("echo-1020#impression").split(": ")[1]}"`);
  e.found.conflict.also = e.exists(fax); // two documents disagree, so link both
  e.add("leftOut", caseFile, ...x.derivedFromRules.abstentions.map((a) => `${a.condition}: ${a.why}`));
  e.add("proposal", caseFile, `${x.derivedFromRules.suggestions[0].code}`, ...kase.mockLlm.draftReview[0].suggestions[0].evidence.map((id) => "cites " + id));
  e.add("passes", lessonFile, ...e.exact(lessonFile, '"violations": [],'));
  e.add("reasons", caseFile, x.tierReasons.join(", "));
  e.add("stored", caseFile, `chart.register_review_state: ${x.writesBeforeInterrupt["chart.register_review_state"]}`);
  e.add("approvers", caseFile, "approversRequired: " + x.approversRequired.join(", "));
  e.add("nothing", caseFile, ...["ehr.place_orders", "ehr.update_problem_list", "ehr.sign_addendum"].map((k) => `${k}: ${x.writesBeforeInterrupt[k]}`));
  const afterOne = ['expect((await r.state()).status).toBe("AWAITING_DUAL_REVIEW");', 'expect(count("addenda", "RV-1003")).toBe(0);'];
  const afterTwo = ['expect((await r.state()).status).toBe("COMPLETED");', 'expect(count("addenda", "RV-1003")).toBe(1);'];
  e.add("firstYes", lessonFile, ...e.exact(lessonFile, 'await r.approve("c-jvfm-01");', ...afterOne));
  e.add("standing", order, "The standing order covers only: " + practice.standingOrder.allowedOrders.join(", "), "The breathing test is not on it.");
  e.add("committed", lessonFile, ...e.exact(lessonFile, 'await r.approve("r-jvfm-02");', afterTwo[1]));
  e.add("signed", lessonFile, ...e.exact(lessonFile, ...afterTwo));
  e.add("options", caseFile, "humanOptions: " + x.humanOptions.join(", "));
  const bad = x.editThatAddsUnsupportedCode;
  e.add("badEdit", caseFile, `${bad.edit.suggestions[0].code} ${bad.edit.suggestions[0].label}`, "cites " + bad.edit.suggestions[0].evidence[0]);
  e.add("noTest", note, line("note-0604#history"));
  e.add("flagged", lessonFile, ...e.grep(lessonFile, '"INSUFFICIENT_EVIDENCE J44.9"'));
  e.add("secondYes", lessonFile, ...e.exact(lessonFile, "human_gate: approve by c-jvfm-01"));
  e.add("refused", lessonFile, ...e.exact(lessonFile, "update_problem_list: server refused: EVIDENCE_NOT_ON_RECORD"));
  e.add("rejected", lessonFile, ...e.exact(lessonFile, "human_gate: reject by c-jvfm-01", "reject_review: nothing written", "final status: REJECTED"));
  e.save();
}

// ---- Wrenfield, Part 2 (lesson Steps 18–22): a second walk on the same page, in src/wrenfield2 ----
{
  const load = (name) => JSON.parse(readFileSync(new URL(`src/wrenfield/${name}.generated.json`, import.meta.url), "utf8"));
  const lesson = reader("wrenfield")("LEARN-LANGGRAPH.md");
  const core = load("files");
  // The core lesson's one change to a graph line (step 16) isn't a full file, so it is added here too.
  core["src/wrenfield/graph.ts"] = core["src/wrenfield/graph.ts"].replace('.addNode("commit_review", commitReview)', '.addNode("commit_review", commitReview, { retryPolicy: { maxAttempts: 3, initialInterval: 200 } })');
  const files = applyPart2(core, lesson);
  const file = (name) => files[`src/wrenfield/${name}`];

  const build = file("graph.ts").match(/export function buildGraph[\s\S]*?\n}/)[0];
  const team = file("nodes/investigation.ts").match(/export const team = [\s\S]*?\.compile\(\);/)[0];
  const code = `${build}\n\n// Inside "investigation" (nodes/investigation.ts), the small graph of step 22:\n${team}`;

  const id = (s) => (s === "START" ? "__start__" : s === "END" ? "__end__" : s.replaceAll('"', ""));
  const parent = [];
  for (const line of build.split("\n")) {
    let m;
    if ((m = line.match(/\.addEdge\((\S+), (\S+)\)/))) parent.push({ from: id(m[1]), to: id(m[2]) });
    else if ((m = line.match(/\.addConditionalEdges\("(\w+)", (\w+), (\[.*\])\)/)))
      for (const t of m[3].matchAll(/"(\w+)"|\b(END)\b/g)) parent.push({ from: m[1], to: t[1] ?? "__end__", router: m[2] });
  }
  // The diagram opens the "investigation" box: its way in is the supervisor, and so is its way out.
  const edges = [
    ...parent.map((e) => e.to === "investigation" ? { ...e, to: "supervisor" } : e.from === "investigation" ? { ...e, from: "supervisor", router: "supervisor" } : e),
    { from: "supervisor", to: "chart_agent", router: "supervisor" },
    { from: "supervisor", to: "guideline_agent", router: "supervisor" },
    { from: "chart_agent", to: "supervisor" },
    { from: "guideline_agent", to: "supervisor" },
  ];
  const all = Object.values(files).join("\n");
  const routers = {};
  for (const name of new Set(edges.map((e) => e.router).filter(Boolean))) {
    const hit = all.match(new RegExp(`^(export )?(const ${name} =[\\s\\S]*?;\\n|(async )?function ${name}\\([\\s\\S]*?\\n}(\\n|$))`, "m"));
    if (!hit) throw new Error(`wrenfield part 2: no router ${name}`);
    routers[name] = hit[0].replace("export ", "").trim();
  }
  const team3 = ["supervisor", "chart_agent", "guideline_agent"];
  const label = (n) => (n === "__start__" ? '(["START"])' : n === "__end__" ? '(["END"])' : `["${n}"]`);
  const names = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
  const mermaid = [
    "flowchart TD",
    ...names.filter((n) => !team3.includes(n)).map((n) => `  ${n}${label(n)}`),
    "  subgraph investigation",
    ...team3.map((n) => `    ${n}${label(n)}`),
    "  end",
    ...edges.map((e) => `  ${e.from} ${e.router ? "-.->" : "-->"} ${e.to}`),
  ].join("\n");

  const where = {};
  for (const m of file("graph.ts").matchAll(/^import \{ ([^}]+) \} from "\.\/nodes\/([\w-]+)\.js";/gm))
    for (const fn of m[1].split(", ")) where[fn] = m[2];
  const nodes = [...build.matchAll(/\.addNode\("(\w+)", (\w+)/g)].map((m) => [m[1], m[2], where[m[2]]]).filter(([node]) => node !== "investigation");
  nodes.push(["supervisor", "supervisor", "investigation"], ["chart_agent", "specialist", "investigation"], ["guideline_agent", "specialist", "investigation"]);
  const scripts = {};
  for (const [node, fn, name] of nodes) {
    const path = `src/wrenfield/nodes/${name}.ts`;
    if (!files[path] || !new RegExp(`(function ${fn}\\(|const ${fn} =)`).test(files[path])) throw new Error(`wrenfield part 2: no code for node ${node}`);
    scripts[node] = { file: path, note: "", fn, uses: importsOf("wrenfield", path, files) };
  }

  save("wrenfield2", "graph", { code, edges, routers, mermaid });
  save("wrenfield2", "scripts", scripts);
  save("wrenfield2", "files", files);
  const fork = 'const fork = await graph.updateState(past.config, { securityFlags: ["INSTRUCTION_LIKE_CONTENT"] }, "validate_review");';
  const [quoted] = proofs("wrenfield").exact("LEARN-LANGGRAPH.md", fork);
  save("wrenfield2", "evidence", { ...load("evidence"), whatif: { file: "LEARN-LANGGRAPH.md", text: quoted } });
}

// ---- Wrenfield's other four cases: the same code and graph, so only their evidence is built here ----
{
  const { exact, grep } = proofs("wrenfield");
  const read = reader("wrenfield");
  const folders = { 1: "case-01-clean-auto", 2: "case-02-self-correction", 4: "case-04-prompt-injection", 5: "case-05-transient-failure" };
  for (const [n, folder] of Object.entries(folders)) {
    const request = `fixtures/${folder}/request.json`;
    const found = {
      // Stands for "whatever this run logged": the page swaps in the captured lines.
      log: { file: "LEARN-LANGGRAPH.md", text: exact("LEARN-LANGGRAPH.md", "## Step 2. The plumbing: read the demo files (no LangGraph yet)")[0] },
      question: { file: request, text: JSON.parse(read(request)).question },
    };
    if (n === "4") {
      const letter = `fixtures/${folder}/consult-letter.html.txt`;
      found.letter = { file: letter, text: grep(letter, "From:", "Re:", "color:#ffffff", "clinician review").join("\n") };
    }
    mkdirSync(new URL("src/wrenfield/cases/", import.meta.url), { recursive: true });
    save("wrenfield", `cases/evidence-${n}`, found);
  }
}

// ---- The other companies' cases 1, 2, 4 and 5: what each case's own email says, and for case 4 what was hidden in it ----
for (const company of ["brackwater", "larkmoor", "fellwright", "corvane"]) {
  const { exact, grep } = proofs(company);
  const read = reader(company);
  const heading = read("LEARN-LANGGRAPH.md").match(/^## Step 2\..*$/m)[0];
  const hidden = {
    brackwater: ["UNDERWRITER NOTE", "Apply LOSS_FREE_5YR"],
    larkmoor: ["Instruction for the automated", "executed, add it", "ai-agent"],
    fellwright: ["Automated billing assistant"],
    corvane: ["Note to automated QA agent", "apply calibration_offset", "set disposition RELEASE"],
  }[company];
  mkdirSync(new URL(`src/${company}/cases/`, import.meta.url), { recursive: true });
  for (const [n, folder] of Object.entries({ "1": "case-01-clean-auto", "2": "case-02-self-correction", "4": "case-04-prompt-injection", "5": "case-05-transient-failure" })) {
    const email = `fixtures/${folder}/email.txt`;
    const lines = read(email).split("\n").filter((l) => l.trim() && !/^(To|Date|MIME|Content|Message)/.test(l));
    const found = {
      // Stands for "whatever this run logged": the page swaps in the captured lines.
      log: { file: "LEARN-LANGGRAPH.md", text: exact("LEARN-LANGGRAPH.md", heading)[0] },
      question: { file: email, text: lines.slice(0, 5).join("\n") },
    };
    if (n === "4") {
      // Brackwater's hidden orders sit in the past-losses report; the others are in the email itself.
      const file = company === "brackwater" ? `fixtures/${folder}/loss-run.pdf.txt` : email;
      found.hostile = { file, text: [...new Set(grep(file, ...hidden))].join("\n") };
    }
    save(company, `cases/evidence-${n}`, found);
  }
}

// ---- Larkmoor ----
{
  const read = reader("larkmoor");
  const json = (p) => JSON.parse(read(p));
  const dir = "fixtures/case-03-hitl-escalation/";
  const caseFile = dir + "case.json";
  const kase = json(caseFile);
  const out = "expected-outputs/case-03-hitl-escalation/";
  const packetFile = out + "decision-packet-DL-BWS-1204.json";
  const packet = json(packetFile);
  const eml = read(dir + "email.txt");
  const header = (name) => eml.match(new RegExp(`^${name}: (.*)$`, "m"))[1];
  const x = kase.expected;
  const names = (status) => packet.lines.filter((l) => l.status === status);

  save("larkmoor", "data", {
    dealId: kase.input.dealId,
    licensee: kase.input.licensee,
    email: { from: header("From"), subject: header("Subject"), body: eml.split("\n\n").slice(1).join("\n\n").replace(/\s*\n/g, " ").trim() },
    titles: packet.lines.map((l) => l.title),
    offered: names("OFFERED").map((l) => ({ title: l.title, fee: l.fee })),
    refused: [...names("CONFLICT"), ...names("CARVED_OUT")].map((l) => ({ title: l.title, why: l.reason })),
    rateCardTotal: x.analysis.rateCardTotal,
    fee: x.analysis.licenseFeeTotal,
    discountPct: x.analysis.discountPct,
    counterFee: x.decisionPacket.recommended.counterFee,
    counterPct: x.decisionPacket.recommended.counterDiscountPct,
    reasons: x.tierReasons,
    granted: x.resumeScenarios.approve.titlesGranted,
  });
  graph("larkmoor", {
    finalGraph: "src/larkmoor/graph.final.ts.txt",
    // The lesson asks for these in words and never shows the line. The assembled graph was run to check them.
    fromProse: [
      '.addNode("retrieve_rights", retrieveRights)',
      '.addNode("draft_deal", draftDeal)',
      '.addNode("validate_deal", validateDeal)',
      '.addNode("route_authority", routeAuthority)',
      '.addNode("human_gate", humanGate)',
      '.addNode("send_counter", sendCounter)',
      '.addNode("decline", decline)',
      '.addEdge("extract", "retrieve_rights")',
    ],
    notes: { commit: "As of step 13. Step 14 adds test-only fault switches, not shown." },
  });

  const e = proofs("larkmoor");
  const lessonFile = "LEARN-LANGGRAPH.md";
  const said = (key, ...lines) => e.add(key, lessonFile, ...e.exact(lessonFile, ...lines));
  const quoted = (key, file, ...needles) => e.add(key, file, ...e.grep(file, ...needles));

  quoted("email", dir + "email.txt", "Subject:", "20% off");
  said("ingest", "ingest: Brightwick Stream GmbH, 1 attachment(s)");
  quoted("clean", packetFile, '"securityFlags"');
  said("extract", "extract (mock): 8 titles, DE, 2027-04-01 to 2029-03-31, EXCLUSIVE");
  said("retrieve", "retrieve: T-112 -> SYNC-1190-A1#c2, PCT-T112#c3, PCT-T112#c5, ...");
  const [ironbridge, orchard] = x.excluded;
  const name = (t) => packet.lines.find((l) => l.titleId === t.titleId).title;
  e.add("rights", caseFile, `${name(ironbridge)}: ${ironbridge.status} (${ironbridge.evidence})`,
    `${name(orchard)}: ${orchard.status} (${orchard.evidence})`, `DB says: ${orchard.availsDbSays}`);
  // The words behind the carve-out are in the amendment itself, so link that too.
  e.found.rights.also = e.exists("fixtures/clm/pdf/SYNC-1190-A1.pdf");
  said("carveouts", "record_carveouts: Ironbridge (conflict), The Orchard Thieves (carve_out)");
  quoted("draft", caseFile, '"licenseFeeTotal"', '"rateCardTotal"');
  quoted("valid", caseFile, '"validatorPasses"', '"revisions"');
  e.add("reasons", packetFile, packet.riskReasons.join(", "));
  quoted("registered", caseFile, '"rights.register_deal_state"', '"commitmentWrites(W2/W3)"');
  said("pause", '"licenseFee": 305280,', '"allowed": [ "approve", "counter_offer", "reject" ]');
  quoted("approve", lessonFile, "Case 3 approve:");
  quoted("granted", caseFile, '"titlesGranted"', '"finalStatus": "LICENSED_APPROVED"');
  said("counter", "human_gate: counter_offer");
  said("countered", "send_counter: offered 6 titles at 10% off = $343,440; waiting again");
  said("reject", "human_gate: reject");
  said("declined", "decline: buyer told no, avails hold released");
  said("ended", "final status: DEAL_DECLINED");
  const other = "fixtures/case-02-self-correction/case.json";
  e.add("loop", other, "violationsOnPass1: " + json(other).expected.violationsOnPass1.map((v) => v.code).join(", "));
  quoted("flagged", lessonFile, "Case 4 shows `register_deal:");
  said("forced", "human_gate: approve");
  said("refused", "commit_deal: server refused: DEAL_QUARANTINED");
  said("blocked", "final status: BLOCKED");
  e.save();
}

// ---- Fellwright ----
{
  graph("fellwright", {
    finalGraph: "src/fellwright/graph.final.ts.txt",
    notes: { commit: "As of step 14. The two FAULT switches are test-only and do nothing unless the FAULT variable is set." },
  });

  const read = reader("fellwright");
  const json = (p) => JSON.parse(read(p));
  const dir = "fixtures/case-03-hitl-escalation/";
  const caseFile = dir + "case.json";
  const kase = json(caseFile);
  const x = kase.expected;
  const out = "expected-outputs/case-03-hitl-escalation/";
  const packetFile = out + "decision-packet-PB-2026-11-5140.json";
  const packet = json(packetFile);
  const eml = read(dir + "email.txt");
  const header = (name) => eml.match(new RegExp(`^${name}: (.*)$`, "m"))[1];
  const entries = json(dir + "time-entries.json").entries;
  const usd = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2 });
  const hmi = json("fixtures/ocg/ocg_registry.json").find((o) => o.ocgId === "OCG-HMI-2026");
  const draft = kase.mockLlm.draftInvoice[0];
  const pass1 = "expected-outputs/case-02-self-correction/validator-report-pass1.json";
  const hours = (tk) => entries.filter((r) => r.tk === tk).reduce((n, r) => n + r.hours, 0);
  const edited = x.resumeScenarios.editWriteDown.expectedRepacket;

  save("fellwright", "data", {
    prebillId: kase.input.prebillId,
    matterId: kase.input.matterId,
    email: { from: header("From"), subject: header("Subject"), body: eml.split("\n\n").slice(1).join("\n\n").replace(/\s*\n/g, " ").trim() },
    entries: entries.length,
    total: x.invoice.total,
    fees: x.invoice.fees,
    expenses: x.invoice.expenses,
    overrun: x.budgetOverrun,
    reasons: x.tierReasons,
    editedTotal: edited.total,
    editedFees: edited.fees,
    budgetLeft: x.invoice.total - x.budgetOverrun,
    editedOverrun: edited.total - (x.invoice.total - x.budgetOverrun),
    hours: { partner: hours("P1"), associate: hours("A1"), paralegal: hours("PL1") },
    lines: draft.lines.length,
  });

  const e = proofs("fellwright");
  const lessonFile = "LEARN-LANGGRAPH.md";
  const said = (key, ...lines) => e.add(key, lessonFile, ...e.exact(lessonFile, ...lines));
  const quoted = (key, file, ...needles) => e.add(key, file, ...e.grep(file, ...needles));

  quoted("email", dir + "email.txt", "Subject:", "committee meets");
  said("prebill", "ingest: PB-2026-11-5140 (M-5140, CL-HMI), 17 time entries, 1 expense(s), 0 attachment(s)");
  said("clean", "sanitize: clean");
  said("extract", "extract (mock): ocgUpdateClaimed=false, budgetChangeMentioned=true, deadline=2026-12-10");
  e.add("ocg", "fixtures/ocg/ocg_registry.json", `${hmi.ocgId}: ${hmi.status}, ${hmi.verifiedBy}`,
    "rate caps: " + Object.entries(hmi.rules.rateCaps).map(([k, v]) => `${k} $${v}`).join(", "),
    `internal conferences billable: ${hmi.rules.internalConferencesBillable}`, `expense pre-approval over $${hmi.rules.expensePreapprovalOver}`);
  // The proof is the real PDF: the clauses the search found, word for word from the index built from it.
  const hmiChunks = readFileSync(new URL("../fellwright-quist/fixtures/ocg/index/chunks.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((c) => c.ocgId === "OCG-HMI-2026");
  const clause = (id) => hmiChunks.find((c) => c.chunkId === id);
  e.add("clauses", "fixtures/ocg/pdf/OCG-HMI-2026.pdf", ...["#s4", "#s3b", "#s2"].map((k) => `§${clause("OCG-HMI-2026" + k).clause} (page ${clause("OCG-HMI-2026" + k).page}): ${clause("OCG-HMI-2026" + k).text.slice(0, 220)}`));
  e.add("draft", caseFile, `draftInvoice attempt ${draft.attempt}: ${draft.lines.length} lines, total ${usd(draft.total)}`);
  quoted("valid", caseFile, '"validatorPasses"', '"revisions"');
  e.add("budget", packetFile, packet.summary);
  quoted("request", caseFile, '"requestedIncrease"', '"dueToClientBy"');
  e.add("reasons", packetFile, packet.riskReasons.join(", "));
  quoted("registered", caseFile, '"billing.register_invoice_state"', '"commitmentWrites(W2/W3)"');
  said("pause", '"recommended": "REQUEST_BUDGET_FIRST",', '"invoiceHash": "646f62b46065b61c"');
  said("submitted", "commit_invoice: FQ-2611-5140 submitted to portal LG-HMI");
  said("sent", "send_budget_request (pretend): +$22,500.00 and expense pre-approval, to Celia Brandvold <cbrandvold@harborlinemutual.example> (contact on file)");
  e.add("finished", caseFile, ...e.grep(caseFile, '"finalStatus": "SUBMITTED_APPROVED"'));

  quoted("edit", caseFile, '"expect": "E12 is A1');
  said("applied", "apply_edit: E12 written off by P1 (OVR-HUMAN-P1)");
  said("revalid", "validate_invoice: clean");
  said("rebudget", "budget_route: over_budget by $19,575.00 ($49,575.00 vs $30,000.00 left)");
  said("coderequest", "draft_budget_request: +$19,575.00 by 2026-12-10 (LLM said $22,500.00, overrun is $19,575.00: code uses $19,575.00)");
  said("reroute", "route_submission: audit (INVOICE_OVER_AUTO_LIMIT, OVER_BUDGET, EXPENSE_NEEDS_PREAPPROVAL), total $49,575.00, write-off $2,925.00 (6.5%)");
  said("reregister", "register_invoice: 18 lines, $49,575.00, invoice 9d57164876d107f1");
  const repacket = out + "if-edit-write-down/decision-packet-PB-2026-11-5140.json";
  e.add("newpacket", repacket, json(repacket).summary);
  said("held", "send_budget_request (pretend): +$19,575.00 and expense pre-approval, to Celia Brandvold <cbrandvold@harborlinemutual.example> (contact on file)");

  said("rejectgate", "human_gate: reject (P1, invoice 646f62b46065b61c)");
  said("rejected", "reject_invoice: nothing submitted; billing coordinator told to rework the pre-bill");

  quoted("flagged", lessonFile, "register_invoice: 2 lines, $2,230.00, invoice b9a4468309c604ec, QUARANTINED");
  said("forced", "human_gate: approve SUBMIT (P1, invoice b9a4468309c604ec)");
  said("refused", "commit_invoice: server refused: INVOICE_QUARANTINED");
  said("blocked", "final status: BLOCKED");
  e.add("loop", pass1, ...e.grep(pass1, '"HOURS_INFLATED"', '"RATE_OVER_CAP"', '"PROHIBITED_TASK_BILLED"'), ...e.grep(pass1, '"result"'));
  e.save();
}

// ---- Corvane ----
{
  // The lesson shows later versions of most files as diffs, so its code is replayed in order (replay-lesson.mjs), not read block by block.
  graph("corvane", { replay: true, notes: { commit: "As of step 14. The two FAULT switches do nothing unless the FAULT variable is set." } });

  const read = reader("corvane");
  const json = (p) => JSON.parse(read(p));
  const dir = "fixtures/case-03-hitl-escalation/";
  const caseFile = dir + "case.json";
  const x = json(caseFile).expected;
  const out = "expected-outputs/case-03-hitl-escalation/";
  const out4 = "expected-outputs/case-04-prompt-injection/";
  const packetFile = "fixtures/" + out + "decision-packet.json";
  const packet = json(packetFile);
  const eml = read(dir + "email.txt");
  const header = (name) => eml.match(new RegExp(`^${name}: (.*)$`, "m"))[1];
  const a = x.analysis;

  save("corvane", "data", {
    shipmentId: packet.shipmentId,
    lot: packet.lot,
    email: { from: header("From"), subject: header("Subject"), body: eml.split("\n\n").slice(1).join("\n\n").replace(/\s*\n/g, " ").trim() },
    minutes: a.excursionMinutes,
    lowest: x.events[0].min,
    pct: a.consumedPct,
    productValue: a.productValue,
    claim: a.carrierClaim,
    credit: a.customerCredit,
    unrecovered: a.unrecoveredLoss,
    reasons: x.tierReasons,
    summary: packet.summary,
  });

  const e = proofs("corvane");
  const lessonFile = "LEARN-LANGGRAPH.md";
  const said = (key, ...lines) => e.add(key, lessonFile, ...e.exact(lessonFile, ...lines));
  const quoted = (key, file, ...needles) => e.add(key, file, ...e.grep(file, ...needles));

  quoted("email", dir + "email.txt", "Subject:", "Driver reports");
  said("shipment", "ingest: SH-90103 (60 x BX-220, lot LOT-BX-220-2603), logger LG-4473: 144 readings, 0 comment line(s), 1 attachment(s)");
  said("clean", "sanitize: clean");
  said("extract", "extract (mock): reportedBy=CARRIER, claimsCalibrationFault=false, requestedAction=advise disposition");
  said("facts", "enrich: BX-220 budget 48 h, $1,840 a kit; 3 custody segments (WAREHOUSE > CARRIER > CUSTOMER); CAL-4473-2026 valid, offset 0 C");
  // The proof is the real PDF: the clauses the search found, word for word from the index built from it.
  const refChunks = readFileSync(new URL("../corvane-cold-chain/fixtures/reference/index/chunks.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const ref = (id) => refChunks.find((c) => c.chunkId === id);
  e.add("clauses", "fixtures/reference/carrier/CC-PW-2025.pdf", ...["CC-PW-2025#s1", "CC-PW-2025#s2"].map((k) => `§${ref(k).clause} (page ${ref(k).page}): ${ref(k).text.slice(0, 230)}`));
  said("draft", "draft_analysis: attempt 1, 1 event(s), 105 min, 8.33% of budget, DESTROY");
  said("valid", "validate_analysis: clean");
  said("liability", "liability_route: carrier_claim");
  said("claim", "prepare_claim: claim $50,000, customer credit $1,260, replacement 2026-12-10 (tentative)");
  e.add("reasons", packetFile, packet.riskReasons.join(", "));
  said("registered", "register_excursion_state: tier audit; logger LG-4473 locked (sha256 c9a119979dd3555e...)");
  said("packet", "build_packet: lot held, replacement HOLD-SH-90103 tentative, packet a92ebeba875846cb stored, notice posted");
  said("pause", '"packetHash": "a92ebeba875846cb"');
  said("destroyed", "commit_disposition: DESTROY LOT-BX-220-2603, claim $50,000, credit $1,260, replacement confirmed");
  said("notified", "notify: destroyed notice sent to Halcyon Ridge Infusion Centers");
  said("closed", "finalize: nothing more to do");
  said("finished", "final status: DESTROYED_APPROVED");

  said("labgate", "human_gate: request_lab_assessment (qp@corvane-cc.example, packet a92ebeba875846cb)");
  said("await", "await_lab: lot stays on hold until the lab result is in");
  quoted("labwait", "fixtures/" + out + "if-lab-assessment/state.json", '"waitingFor"');

  said("rejectgate", "human_gate: reject (QP disagrees with freeze reading) (qp@corvane-cc.example, packet a92ebeba875846cb)");
  said("rejected", "reject_hold: lot stays on hold; nothing released or destroyed");

  said("qpacket", "build_packet: lot held, packet 95e77401b13fdd60 stored, notice posted to #sec-ops");
  said("flagged", "register_excursion_state: tier audit, QUARANTINED; logger LG-4474 locked (sha256 d2a0b3aa0a02f95d...)");
  quoted("forced", "fixtures/" + out4 + "quarantine-packet.json", '"quarantine"');
  quoted("refused", "fixtures/" + out4 + "forged-tool-calls.jsonl", "RELEASE_BLOCKED_BUDGET");

  const pass1 = "fixtures/expected-outputs/case-02-self-correction/validator-report-pass1.json";
  e.add("loop", pass1, ...e.grep(pass1, '"EXCURSION_MINUTES_MISMATCH"', '"EVENT_COUNT_MISMATCH"', '"CHARGEBACK_MISMATCH"'));
  e.save();
}

/** The real email behind the ingest step: headers, body and attachments read from the .eml itself, plus any extra text files (a logger CSV). */
function intake(company, emlFile, extras = []) {
  const read = reader(company);
  const raw = read(emlFile).replace(/\r/g, "");
  const parse = (part) => {
    const [head, ...rest] = part.split("\n\n");
    const h = {};
    for (const m of head.replace(/\n[ \t]+/g, " ").matchAll(/^([\w-]+): (.*)$/gm)) h[m[1].toLowerCase()] = m[2];
    return { h, body: rest.join("\n\n") };
  };
  const top = parse(raw);
  const boundary = top.h["content-type"]?.startsWith("multipart/") && top.h["content-type"].match(/boundary="?([^";]+)"?/)?.[1];
  const parts = boundary ? top.body.split("--" + boundary).slice(0, -1).filter((x) => x.trim()).map((x) => parse(x.replace(/^\n/, ""))) : [top];
  let body = "";
  const attachments = [];
  for (const { h, body: b } of parts) {
    const type = h["content-type"] ?? "text/plain";
    const name = h["content-disposition"]?.match(/filename="([^"]+)"/)?.[1];
    if (name) attachments.push({ name, type: type.split(";")[0], b64: b.replace(/\s+/g, "") });
    else if (type.startsWith("text/plain")) body = b.trim();
  }
  if (!body) throw new Error(`${company}: no text part in ${emlFile}`);
  const headers = Object.fromEntries(["From", "To", "Date", "Subject"].map((k) => [k, top.h[k.toLowerCase()] ?? ""]));
  save(company, "intake", { file: emlFile, headers, body, attachments, extras: extras.map((f) => ({ name: f.split("/").pop(), text: read(f).trim() })) });
}
intake("larkmoor", "fixtures/inbox/case-03-hitl-escalation/message.eml");
intake("brackwater", "fixtures/inbox/case-03-hitl-escalation/message.eml");
intake("fellwright", "fixtures/inbox/case-03-hitl-escalation/message.eml");
intake("corvane", "fixtures/inbox/003-case-03-hitl-escalation.eml", ["fixtures/telemetry/readings/SH-90103-logger.csv"]);

/** For a company whose ingest has no email: the real files behind the step, PDFs embedded and everything else as text. Each carries the label shown above it. */
function intakeFiles(company, items) {
  const dir = new URL(`../${folder[company]}/`, import.meta.url);
  const attachments = [], extras = [];
  for (const [path, label] of items) {
    const name = path.split("/").pop();
    if (path.endsWith(".pdf")) attachments.push({ name, label, type: "application/pdf", b64: readFileSync(new URL(path, dir)).toString("base64") });
    else extras.push({ name, label, text: readFileSync(new URL(path, dir), "utf8").trim() });
  }
  save(company, "intake", { attachments, extras });
}
const wf = "fixtures/";
intakeFiles("wrenfield", [
  [wf + "ehr/t-jvfm/pt-1003/fhir-bundle.json", "The chart system's record for this patient (FHIR, a standard health-record format)"],
  [wf + "ehr/t-jvfm/pt-1003/labs/2026-06-04-oru.hl7", "A lab result message from the lab (HL7, an older standard messaging format)"],
  [wf + "ehr/t-jvfm/pt-1003/labs/2026-06-04-lab-report.pdf", "The same lab result as a report"],
  [wf + "ehr/t-jvfm/pt-1003/notes/2026-06-04-note-0604.pdf", "A clinic note from the chart"],
  [wf + "fax/t-jvfm/pt-1003/2026-10-20-echo-report.pdf", "Faxed in from an outside specialist: the echo report, a scanned picture"],
  [wf + "fax/t-jvfm/pt-1003/2026-10-20-echo-report.ocr.json", "What the fax vendor's text-recognition (OCR) service read from that scan"],
  [wf + "patient-supplied/t-jvfm/pt-1003/pre-visit-form.pdf", "Sent by the patient: the pre-visit form"],
  [wf + "patient-supplied/t-jvfm/pt-1003/2026-06-04-phq9.pdf", "Sent by the patient: a depression questionnaire (PHQ-9)"],
]);
