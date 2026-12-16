// Builds src/<company>/front.generated.json for a company whose graph starts from a trigger: the files the trigger steps show,
// the script each step uses, and a quote from a real run of the trigger (evidence/trigger/ingress-<case>.json) for every case.
//   node sync-front.mjs larkmoor      (run `npm run <co>:trigger` first, which writes the evidence)
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const ROOT = (p) => new URL(`../../${p}`, import.meta.url);
const CONFIG = {
  larkmoor: {
    folder: "portfolio/larkmoor-pictures",
    files: ["src/lib/mailbox.ts", "src/lib/mailTrigger.ts", "src/larkmoor/trigger.ts", "src/larkmoor/lib/resolve.ts"],
    scripts: {
      __trigger__: { file: "src/larkmoor/trigger.ts", fn: "trigger", note: "Plays the mail server: delivers the real .eml from the inbox folder to the mail door, as a mail server would.", uses: [{ path: "src/lib/mailTrigger.ts", names: ["CASES", "mailTrigger"] }] },
      __door__: { file: "src/lib/mailbox.ts", fn: "receive", note: "Addressee, Message-ID, size, attachment types, and whether this Message-ID was seen before. It does not judge the sender.", uses: [] },
      __who__: { file: "src/larkmoor/lib/resolve.ts", fn: "resolveLicensee", note: "Reads the request number from the subject, looks it up in the licensee table, and checks the sender's domain against that licensee's verified domains.", uses: [{ path: "src/lib/mailbox.ts", names: ["parseEml"] }] },
      __run__: { file: "src/lib/mailTrigger.ts", fn: "mailTrigger", note: "One accepted email becomes one thread; the graph is called with that thread's id and the licensee ID that was looked up.", uses: [{ path: "src/lib/mailbox.ts", names: ["Door", "openSeen", "parseEml", "receive"] }] },
    },
    proofs: {
      trigger: ["mail server delivers", "subject:"],
      door: ["door: accepted", "wrong mailbox"],
      who: ["who is this:", "looked up licensees", "sender domain"],
      run: ["mail server retries", "run started"],
    },
  },
  brackwater: {
    folder: "portfolio/brackwater-specialty",
    files: ["src/lib/mailbox.ts", "src/lib/mailTrigger.ts", "src/brackwater/trigger.ts", "src/brackwater/lib/resolve.ts"],
    scripts: {
      __trigger__: { file: "src/brackwater/trigger.ts", fn: "trigger", note: "Plays the mail server: delivers the real .eml from the inbox folder to the mail door, as a mail server would.", uses: [{ path: "src/lib/mailTrigger.ts", names: ["CASES", "mailTrigger"] }] },
      __door__: { file: "src/lib/mailbox.ts", fn: "receive", note: "Addressee, Message-ID, size, attachment types, and whether this Message-ID was seen before. It does not judge the sender.", uses: [] },
      __who__: { file: "src/brackwater/lib/resolve.ts", fn: "resolveSubmission", note: "Looks the sender's domain up in the broker table, reads the received time from the Date header, and mints the submission ID from the message's place in the mailbox's arrival order.", uses: [] },
      __run__: { file: "src/lib/mailTrigger.ts", fn: "mailTrigger", note: "One accepted email becomes one thread; the graph is called with that thread's id and what the lookup found.", uses: [{ path: "src/lib/mailbox.ts", names: ["Door", "openSeen", "parseEml", "receive"] }] },
    },
    proofs: {
      trigger: ["mail server delivers", "subject:"],
      door: ["door: accepted", "wrong mailbox"],
      who: ["who is this:", "received time", "submission ID"],
      run: ["mail server retries", "run started"],
    },
  },
  corvane: {
    folder: "portfolio/corvane-cold-chain",
    files: ["src/lib/mailbox.ts", "src/lib/mailTrigger.ts", "src/corvane/trigger.ts", "src/corvane/lib/resolve.ts"],
    scripts: {
      __trigger__: { file: "src/corvane/trigger.ts", fn: "trigger", note: "Plays the mail server: delivers the real .eml from the inbox folder to the mail door, as a mail server would.", uses: [{ path: "src/lib/mailTrigger.ts", names: ["CASES", "mailTrigger"] }] },
      __door__: { file: "src/lib/mailbox.ts", fn: "receive", note: "Addressee, Message-ID, size, attachment types, and whether this Message-ID was seen before. It does not judge the sender.", uses: [] },
      __who__: { file: "src/corvane/lib/resolve.ts", fn: "resolveShipment", note: "Reads the shipment number from the subject and looks it up in the shipment ledger. Reports whether the quoted logger and the sender's domain agree.", uses: [] },
      __run__: { file: "src/lib/mailTrigger.ts", fn: "mailTrigger", note: "One accepted email becomes one thread; the graph is called with that thread's id and what the lookup found.", uses: [{ path: "src/lib/mailbox.ts", names: ["Door", "openSeen", "parseEml", "receive"] }] },
    },
    proofs: {
      trigger: ["mail server delivers", "subject:"],
      door: ["door: accepted", "wrong mailbox"],
      who: ["which shipment:", "logger check:", "sender domain"],
      run: ["mail server retries", "run started"],
    },
  },
  fellwright: {
    folder: "portfolio/fellwright-quist",
    files: ["src/lib/mailbox.ts", "src/fellwright/trigger.ts", "src/fellwright/lib/resolve.ts"],
    scripts: {
      __trigger__: { file: "src/fellwright/trigger.ts", fn: "trigger", note: "Asks the billing system which pre-bills are ready. The scheduler's clock is the real-world trigger; here a script plays the tick.", uses: [{ path: "src/lib/mailbox.ts", names: ["openSeen", "Seen"] }] },
      __door__: { file: "src/fellwright/trigger.ts", fn: "tick", note: "One tick: the period's PENDING_REVIEW pre-bills, minus those a run was already started for. The pre-bill id is read from the billing row (lib/resolve.ts).", uses: [{ path: "src/lib/mailbox.ts", names: ["Seen"] }, { path: "src/fellwright/lib/resolve.ts", names: ["pickPrebill", "readyPrebills"] }] },
      __run__: { file: "src/fellwright/trigger.ts", fn: "trigger", note: "One new pre-bill becomes one thread; the graph is called with that thread's id.", uses: [{ path: "src/lib/mailbox.ts", names: ["openSeen"] }] },
    },
    proofs: {
      trigger: ["scheduler fires: month-end", "billing system:"],
      door: ["new to the scheduler", "which pre-bill:"],
      run: ["scheduler fires again", "a tick for period", "run started"],
    },
  },
  wrenfield: {
    folder: "portfolio/wrenfield-health",
    files: ["src/wrenfield/auth.ts", "src/wrenfield/trigger.ts", "src/wrenfield/lib/resolve.ts"],
    scripts: {
      __trigger__: { file: "src/wrenfield/trigger.ts", fn: "trigger", note: "Plays the chart screen: sends the request with the clinician's token, then starts the review if the door allows it.", uses: [{ path: "src/wrenfield/auth.ts", names: ["authenticateToken", "checkRun"] }] },
      __door__: { file: "src/wrenfield/auth.ts", fn: "checkRun", note: "The two checks the server runs on every request: who is asking, and what they may ask for.", uses: [] },
      __who__: { file: "src/wrenfield/lib/resolve.ts", fn: "stamp", note: "Adds what the request must not say for itself: the practice and clinician from the token, the patient checked against the practice, and the minted review ID.", uses: [] },
      __run__: { file: "src/wrenfield/trigger.ts", fn: "trigger", note: "An allowed request becomes one thread; the graph is called with the case's name and what was stamped.", uses: [{ path: "src/wrenfield/auth.ts", names: ["checkRun"] }] },
    },
    proofs: {
      trigger: ["clinician presses"],
      door: ["no token ->", "caller adds its own answers", "Dr. Teasel"],
      who: ["who is asking:", "which chart:", "review ID minted"],
      run: ["genuine request", "run started"],
    },
  },
};

const company = process.argv[2];
const cfg = CONFIG[company];
if (!cfg) throw new Error(`sync-front: no config for "${company}". Known: ${Object.keys(CONFIG).join(", ")}`);
const files = Object.fromEntries(cfg.files.map((f) => [f, readFileSync(ROOT(f), "utf8").trimEnd()]));
for (const s of Object.values(cfg.scripts)) if (!files[s.file]) throw new Error(`${company}: script file ${s.file} is not in files`);
const quotes = (caseId) => {
  const file = `evidence/trigger/ingress-${caseId}.json`;
  if (!existsSync(ROOT(`${cfg.folder}/${file}`))) throw new Error(`${company}: no ${file}. Run the trigger first.`);
  const lines = JSON.parse(readFileSync(ROOT(`${cfg.folder}/${file}`), "utf8")).lines;
  return Object.fromEntries(Object.entries(cfg.proofs).map(([key, needles]) => [key, { file, text: needles.map((n) => {
    const line = lines.find((l) => l.startsWith(n) || l.includes(n));
    if (!line) throw new Error(`${company}: "${n}" is not in ${file}`);
    return line;
  }).join("\n") }]));
};
const CASES = { 3: "case-03-hitl-escalation", 1: "case-01-clean-auto", 2: "case-02-self-correction", 4: "case-04-prompt-injection", 5: "case-05-transient-failure" };
const evidence = Object.fromEntries(Object.entries(CASES).map(([n, id]) => [n, quotes(id)]));
writeFileSync(new URL(`src/${company}/front.generated.json`, import.meta.url), JSON.stringify({ files, scripts: cfg.scripts, evidence }, null, 2) + "\n");
console.log(`${company}: front.generated.json saved`);
