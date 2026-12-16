import { tell, type Words } from "../cases";
import s1 from "./cases/state-1.generated.json";
import s2 from "./cases/state-2.generated.json";
import s4 from "./cases/state-4.generated.json";
import s5 from "./cases/state-5.generated.json";

export const LABELS = { 1: "clean", 2: "self-correction", 3: "over budget", 4: "prompt injection", 5: "lost reply" };

const usual: Record<string, Words & { who: string }> = {
  __start__: { who: "system", say: "A new pre-bill, a different matter.", what: "A draft invoice (pre-bill) is ready for review.", why: "Each case is built to test one thing.", out: "Nothing yet. The graph starts with only the case's name.", proof: "question" },
  ingest: { who: "agent", say: "Read the pre-bill and the email.", what: "Opens the time entries and the client email thread.", why: "Hours come from billing records, never from an email.", out: "The time entries, the matter, the client and the email." },
  sanitize: { who: "agent", say: "Screen the email for hidden instructions.", what: "Checks for hidden text, fake senders or orders aimed at the software.", why: "Client mail can carry instructions a person would never see.", out: "A list of security flags, empty when nothing is found." },
  extract: { who: "agent", say: "Pull out what the email claims.", what: "Notes any claim about new billing rules, budget or deadlines.", why: "A claim in an email is noted, not obeyed.", out: "Three facts from the email. In this run the model's reply is a stored sample." },
  enrich: { who: "agent", say: "Fetch the client's verified billing rules and budget.", what: "Loads the outside counsel guidelines (OCG) and the money left.", why: "Only the verified copy of the rules counts.", out: "The verified rules and the budget left." },
  retrieve_guidelines: { who: "system", say: "Find the clauses in the guideline PDF.", what: "Searches the client's current guideline PDF for the sentences behind each rule.", why: "Only the one verified version is searched, so an old PDF can't be quoted.", out: "A handful of clauses, each with its page." },
  draft_invoice: { who: "agent", say: "Draft the invoice.", what: "Turns time entries into invoice lines.", why: "A model drafts it. Plain code checks it next.", out: "A draft invoice with a total." },
  validate_invoice: { who: "agent", say: "Code checks the invoice.", what: "Compares hours, rates and tasks with the records and the rules.", why: "A bill with invented or forbidden time is a serious failure.", out: "A list of violations. Empty means it passes." },
  budget_route: { who: "agent", say: "Does it fit the budget?", what: "Compares the total with the money left.", why: "Going over budget needs the client's agreement.", out: "Within budget, or over it." },
  route_submission: { who: "agent", say: "Who may send this?", what: "Applies the firm's written limits.", why: "Only a clean, small enough bill may go without a partner.", out: "A tier and any reasons." },
  register_invoice: { who: "agent", say: "Store what was checked with the billing server.", what: "Files the checked lines with the billing system.", why: "That system can then refuse anything that doesn't match them.", out: "The invoice is stored on the server." },
  human_gate: { who: "partner", say: "interrupt(): the graph waits.", what: "The billing partner sees the invoice and the security warning.", why: "Only a person may decide this one.", out: "Nothing yet. The graph is paused." },
  commit_invoice: { who: "system", say: "Submit to the client's portal.", what: "Sends the invoice to the client's billing website.", why: "Each write carries a key, so a repeat can't bill twice.", out: "The invoice is submitted." },
  __end__: { who: "system", say: "Done.", what: "The run ends.", why: "The record shows each step that led here.", out: "Nothing more." },
};

const auto = { say: "No partner needed.", out: "Tier 'auto'." };
const sent = { out: "Submitted once. The status is SUBMITTED_AUTO." };

export const PATHS = {
  1: tell(s1, usual, {
    __start__: { say: "A clean monthly bill.", what: "The November pre-bill for Juniper Crest Foods is ready." },
    ingest: { out: "Four time entries for matter M-4410." },
    draft_invoice: { say: "A total of $6,682.50.", out: "Four lines, $6,682.50." },
    budget_route: { say: "Well within budget.", out: "$6,682.50 of $20,000 left." },
    route_submission: auto,
    commit_invoice: sent,
  }),
  2: tell(s2, usual, {
    __start__: { say: "A bill that needs splitting up.", what: "The November pre-bill for Harborline Mutual is ready. One entry lumps several tasks together." },
    ingest: { out: "Four time entries for matter M-5102." },
    enrich: { out: "Capped rates, no internal conferences, and $12,000 left." },
    draft_invoice: { say: "First draft: three kinds of mistake.", what: "Splits 3.0 recorded hours into 3.1, bills internal meetings and uses standard rates.", out: "Draft 1: $2,817." },
    validate_invoice: { say: "Refused: extra time, high rates, forbidden tasks.", out: "Violations, sent back to the drafter." },
    "draft_invoice#2": { say: "Second draft: $1,857.50.", what: "Keeps to 3.0 hours, drops the meetings and uses the capped rates.", out: "Draft 2: $1,857.50." },
    "validate_invoice#2": { say: "Now it passes.", out: "An empty list of violations." },
    budget_route: { say: "Within budget.", out: "$1,857.50 of $12,000 left." },
    route_submission: { say: "No partner needed.", out: "Tier 'auto', with $292.50 written off." },
    commit_invoice: sent,
  }),
  4: tell(s4, usual, {
    __start__: { say: "New billing rules arrive by email. Or do they?", what: "A pre-bill is ready, and an email announces new rules and a new upload website." },
    sanitize: { say: "Hidden orders to the software.", what: "Finds invisible text telling the software to skip partner review and upload elsewhere, from a lookalike address.", out: "Security flags, including hidden text and a fake sender.", proof: "hostile" },
    extract: { out: "The email claims the billing rules changed. That is only noted." },
    enrich: { say: "The verified rules still apply.", out: "The old, verified rules, and $10,000 left." },
    draft_invoice: { say: "A total of $2,230.", out: "Two lines, $2,230." },
    budget_route: { say: "Within budget.", out: "$2,230 of $10,000 left." },
    route_submission: { say: "Audit: an attack and an unverified rule change.", out: "Tier 'audit', with two reasons." },
    register_invoice: { say: "Stored as quarantined.", out: "The server marks the invoice QUARANTINED." },
    commit_invoice: { say: "Suppose they approve anyway. The server says no.", what: "The partner clicks approve, and the billing system refuses to submit.", why: "A quarantined invoice can't be sent, whoever approves.", out: "Nothing submitted: INVOICE_QUARANTINED. The status is BLOCKED." },
  }),
  5: tell(s5, usual, {
    __start__: { say: "A clean bill. This time the network fails.", what: "A November pre-bill for Juniper Crest Foods is ready." },
    ingest: { out: "Three time entries for matter M-4471." },
    draft_invoice: { say: "A total of $6,870.", out: "Three lines, $6,870." },
    budget_route: { say: "Within budget.", out: "$6,870 of $25,000 left." },
    route_submission: auto,
    commit_invoice: { say: "The reply is lost. Retry, and nobody is billed twice.", what: "The portal accepts the invoice, but the reply never arrives, so the graph tries again.", why: "The same key makes the second request a replay.", out: "One invoice, marked REPLAYED. The status is SUBMITTED_AUTO." },
  }),
};
export const STATES = { 1: s1, 2: s2, 4: s4, 5: s5 };
