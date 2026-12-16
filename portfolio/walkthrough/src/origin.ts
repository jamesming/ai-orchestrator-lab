// Where each kind of evidence file would come from in a real company. Acronyms are spelled out for readers who don't know them.
// The first rule whose pattern matches the file's path wins. Every evidence file gets a line: where it comes from in a real company, with no warnings.
type Rule = [RegExp, string];


const run: Rule = [/LEARN-LANGGRAPH\.md$|^run-log$/, "The agent's own run log. A real company keeps this as an audit trail of every step the agent took."];
const packet: Rule = [/^run-packet$/, "The decision packet shown to the approver while the agent waits: the draft, the reasons and what was left out."];
const status: Rule = [/^run-status$/, "The final status the agent records for the case in the company's own system."];
const modelReply: Rule = [/fixtures\/case-[^/]+\/case\.json$/, "Hand-written test scaffolding: which case this is (who it is about, its reference numbers), the stored model replies, and the expected answers. In real use the reference numbers come from a lookup on the sender or the triggering system, and the replies arrive live from the model service or a company system."];
const toolLog: Rule = [/expected-outputs\/.*tool-calls\.jsonl$/, "The agent's audit log: one line for each call it made to a company system, in order."];
const slackPost: Rule = [/expected-outputs\/.*slack[^/]*\.json$/, "A notice the agent posts in the team's Slack channel."];

const RULES: Record<string, Rule[]> = {
  wrenfield: [
    [/evidence\/trigger\/ingress-/, "The log of one request arriving: the clinician's button press, the access check's answers to a missing token, a stranger's token, a caller who adds answers and another practice's clinician, and the review it starts. A real company keeps this in its server and application logs."],
    run,
    [/consult-letter/, "A letter from an outside office, received by fax or email. Nobody has checked who really sent it."],
    packet,
    status,
    [/fixtures\/case-[^/]+\/request\.json$/, "The clinician's request, sent from the electronic health record (EHR) screen when they open the patient's chart."],
    modelReply,
    [/fixtures\/seed\.json$/, "Made-up patients and rules. In a real clinic the patients come from the electronic health record (EHR) system."],
    [/fixtures\/ehr\//, "The clinic's electronic health record (EHR) system, read through its FHIR (Fast Healthcare Interoperability Resources) interface, the standard way health systems share records."],
    [/fixtures\/fax\//, "A fax from an outside specialist. A fax service keeps the scan, and OCR (optical character recognition) reads the text."],
    [/fixtures\/inbox\//, "The clinic's email system. Anyone can send to it, so the agent never trusts what it says."],
    [/fixtures\/external\//, "An outside feed: the insurer's billing records, or a pharmacy network's record of what was dispensed."],
    [/fixtures\/patient-supplied\//, "The patient portal, or forms the patient filled in themselves."],
    [/fixtures\/reference\/guidelines\//, "A published clinical guideline from a medical society. Reference material, not patient data."],
    [/fixtures\/reference\//, "The practice's own signed policy documents, such as a standing order from the medical director."],
    [/fixtures\/corpus\//, "A document ingestion pipeline: software that splits each PDF (Portable Document Format) into short searchable passages."],
  ],
  brackwater: [
    [/evidence\/trigger\/ingress-/, "The log of one email arriving: the mail server's delivery, the mail door's decision, the retry the door recognises, and the run it starts. A real company keeps this in its mail server and application logs."],
    run,
    packet,
    status,
    [/fixtures\/case-[^/]+\/application\.pdf\.txt$/, "The broker's application: a PDF (Portable Document Format) attached to their email. The agent reads its text layer."],
    modelReply,
    toolLog,
    slackPost,
    [/expected-outputs\/.*decision-packet[^/]*\.json$/, "The decision packet the agent sends to the senior underwriter's review queue, with its reasons, so they can decide quickly."],
    [/expected-outputs\/.*validator-report\.json$/, "The checker's report: the rules code applied to the draft price, and any it broke."],
    [/expected-outputs\/.*policy-admin\.csv$/, "A row written to the policy administration system, the insurer's record of its policies."],
    [/fixtures\/seed\.json$/, "Made-up rating tables, brokers and claims that the test cases are built from. A real MGA (managing general agent, an insurer's delegated underwriter) already has these in its rating, policy administration and claims systems."],
    [/fixtures\/inbox\//, "A broker's email to the underwriting submissions mailbox. Anyone can send to it, so the agent never trusts what it says."],
    [/fixtures\/db\//, "The company's existing rating, policy administration and claims systems."],
    [/fixtures\/reference\//, "The company's own rating manual and signed authority grant, kept on its intranet."],
  ],
  larkmoor: [
    [/evidence\/trigger\/ingress-/, "The log of one email arriving: the mail server's delivery, the mail door's decision, the retry the door recognises, and the run it starts. A real company keeps this in its mail server and application logs."],
    run,
    packet,
    status,
    modelReply,
    toolLog,
    slackPost,
    [/expected-outputs\/.*decision-packet[^/]*\.json$/, "The decision packet the agent hands to the approver at the deal desk, with its reasons, so they can decide quickly."],
    [/fixtures\/case-[^/]+\/email\.txt$/, "A buyer's email to the licensing mailbox. Anyone can send to it, so the agent never trusts what it says."],
    [/fixtures\/seed\.json$/, "Made-up titles, licensees and rules that the test cases are built from. A real studio already has these in its rights management system and ERP (enterprise resource planning) system."],
    [/fixtures\/clm\//, "The CLM (contract lifecycle management) system, where the studio keeps every signed contract."],
    [/fixtures\/index\/|fixtures\/corpus\//, "A search index. Software splits each contract into short passages so the agent can look them up."],
    [/fixtures\/inbox\//, "A buyer's email to the licensing mailbox. Anyone can send to it, so the agent never trusts what it says."],
    [/fixtures\/db\//, "The studio's existing rights management system, deal desk and ERP (enterprise resource planning) system."],
    [/fixtures\/reference\//, "The studio's own rate card, policy and templates, kept on its intranet."],
  ],
  corvane: [
    [/evidence\/trigger\/ingress-/, "The log of one email arriving: the mail server's delivery, the mail door's decision, the retry the door recognises, and the run it starts. A real company keeps this in its mail server and application logs."],
    run,
    packet,
    status,
    modelReply,
    toolLog,
    slackPost,
    [/expected-outputs\/.*(decision|quarantine)-packet[^/]*\.json$/, "The decision packet the agent sends to the Qualified Person's review queue, with its reasons, so they can decide quickly."],
    [/expected-outputs\/.*validator-report[^/]*\.json$/, "The checker's report: the numbers code recomputed from the logger's readings, and any the draft got wrong."],
    [/expected-outputs\/.*state\.json$/, "The run's saved state while it waits for the laboratory, kept in the checkpoint store."],
    [/fixtures\/case-[^/]+\/email\.txt$/, "An email from the carrier's exceptions desk to the excursions mailbox. Anyone can send to it, so the agent never trusts what it says."],
    [/fixtures\/telemetry\//, "The temperature logger's own data file and calibration records, kept in the telemetry system."],
    [/fixtures\/db\//, "The company's existing shipping, custody and quality ledger."],
    [/fixtures\/reference\//, "The company's own signed policy, stability data and carrier contract, kept on its intranet."],
    [/fixtures\/inbox\//, "The carrier's email to the excursions mailbox. Anyone can send to it, so the agent never trusts what it says."],
  ],
  fellwright: [
    [/evidence\/trigger\/ingress-/, "The log of one scheduler tick: the billing system's ready pre-bills, the ones the scheduler had not started, the next morning's tick that finds nothing new, and the run it starts. A real company keeps this in its scheduler and application logs."],
    run,
    packet,
    status,
    modelReply,
    [/expected-outputs\/.*decision-packet[^/]*\.json$/, "The decision packet the agent hands to the billing partner's approval screen, with its reasons, so they can decide quickly."],
    [/expected-outputs\/.*validator-report[^/]*\.json$/, "The checker's report: the rules code applied to the draft invoice, and any it broke."],
    [/fixtures\/case-[^/]+\/email\.txt$/, "An email in the matter's mailbox. Anyone can send to it, so the agent never trusts what it says."],
    [/fixtures\/case-[^/]+\/time-entries\.json$/, "The firm's time-and-billing system: every hour each lawyer recorded, as the system keeps them."],
    [/fixtures\/ocg\//, "Legal Ops (legal operations) keeps each client's verified OCG (outside counsel guidelines) and the rules read from it."],
    [/fixtures\/db\//, "The firm's existing time-and-billing system and e-billing gateway settings."],
    [/fixtures\/reference\//, "The firm's own billing policy and templates, kept on its intranet."],
    [/fixtures\/inbox\//, "A client's email to the matter mailbox. Anyone can send to it, so the agent never trusts what it says."],
  ],
  rookhollow: [
    [/evidence\/trigger\/ingress-/, "The log of one alert arriving: the monitor's signed message, the front door's answer to a forged one and a genuine one, the queue holding one run, and the worker claiming it. A real company keeps this in its web server and queue logs."],
    [/evidence\/graph-runs\//, "The run's audit record: every step the agent took and every call the gateway allowed or refused. A real company keeps this for its auditors."],
    [/fixtures\/untrusted\/[^/]+\/alert\.json$/, "An alert from the monitoring tool. It is outside text, so the agent never trusts what it says."],
    [/fixtures\/untrusted\/[^/]+\/log\.txt$/, "A recent slice of the service's log, from the log store. Whoever controls the program controls what it logs."],
    [/fixtures\/seed\.json$/, "Made-up customers, clusters, pods and signed runbooks that the test cases are built from. A real customer's cluster and runbooks live in its own systems."],
    [/fixtures\/reference\//, "A signed standing runbook (a page of pre-approved fixes with limits), kept by the customer's operations team."],
  ],
};

/** A plain-language sentence on where this file comes from in real life, or nothing if no rule fits. */
export const originOf = (company: string, file: string) => RULES[company]?.find(([re]) => re.test(file))?.[1];
