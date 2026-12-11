// Builds each company's *.generated.json from its own demo files, so figures and code aren't retyped.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const folder = { brackwater: "brackwater-specialty", wrenfield: "wrenfield-health", larkmoor: "larkmoor-pictures" };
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
function graph(company, { patches = [], notes = {}, finalGraph, fromProse = [] } = {}) {
  const lesson = reader(company)("LEARN-LANGGRAPH.md");
  const blocks = [...lesson.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((m) => m[1].trimEnd());

  // A lesson that shows the whole buildGraph only once, then changes it, needs graph.ts assembled by hand (finalGraph).
  // Every node and edge line in that file has to appear in the lesson, or be listed in fromProse.
  const assembled = finalGraph && readFileSync(new URL(finalGraph, import.meta.url), "utf8").trimEnd();
  let code = (assembled || lesson).match(/export function buildGraph[\s\S]*?\n}(\n|$)/g).at(-1).trimEnd();
  if (assembled) {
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
      const targets = m[3].startsWith("[") ? [...m[3].matchAll(/"(\w+)"/g)] : [...m[3].matchAll(/: "(\w+)"/g)];
      for (const t of targets) edges.push({ from: m[1], to: t[1], router: m[2] });
    }
  }

  const routers = {};
  for (const name of new Set(edges.map((e) => e.router).filter(Boolean))) {
    // Either `export const name = ...;` or `export function name(...) { ... }`. The lesson's last one wins.
    const found = lesson.match(new RegExp(`^export (const ${name} =[\\s\\S]*?;\\n|function ${name}\\([\\s\\S]*?\\n}\\n)`, "gm"));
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

  const written = lessonFiles(company, lesson);
  if (assembled) written[`src/${company}/graph.ts`] = assembled;
  const scripts = {};
  for (const [, node, fn] of code.matchAll(/\.addNode\("(\w+)", (\w+)/g)) {
    const block = blocks.filter((b) => new RegExp(`function ${fn}\\(`).test(b)).at(-1);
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
