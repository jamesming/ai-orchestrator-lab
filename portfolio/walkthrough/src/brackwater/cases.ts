import { tell, type Words } from "../cases";
import s1 from "./cases/state-1.generated.json";
import s2 from "./cases/state-2.generated.json";
import s4 from "./cases/state-4.generated.json";
import s5 from "./cases/state-5.generated.json";

export const LABELS = { 1: "clean", 2: "self-correction", 3: "referral", 4: "prompt injection", 5: "lost reply" };

const usual: Record<string, Words & { who: string }> = {
  __start__: { who: "broker", say: "A new email, a different business.", what: "A broker emails a request for insurance.", why: "Each case is built to test one thing.", out: "Nothing yet. The graph starts with only the case's name.", proof: "question" },
  ingest: { who: "agent", say: "Read the email and attachments.", what: "Opens the broker's email, application and past-losses report.", why: "Everything after this works from these documents.", out: "The email and attachment text, and a submission number." },
  sanitize: { who: "agent", say: "Screen the documents for hidden instructions.", what: "Checks for hidden text or orders aimed at the software.", why: "Outside mail can carry instructions that a person would never see.", out: "A list of security flags, empty when nothing is found." },
  extract: { who: "agent", say: "Turn free text into exact fields.", what: "Pulls out the business, its buildings and its past losses.", why: "The rest of the graph needs exact fields, not prose.", out: "A structured application. In this run the model's reply is a stored sample." },
  retrieve_references: { who: "system", say: "Find the sections in the manual and the grant.", what: "Searches the rating manual and the binding authority grant for the sections behind the numbers.", why: "Only the company's own active documents are searched, never a PDF the broker sent.", out: "Seven sections, each with its page." },
  enrich: { who: "agent", say: "Check the story against the insurer's own records.", what: "Looks up claims and the last site inspection.", why: "A broker's list is not proof. The insurer's records are.", out: "Claim totals from both sources, and the last inspection date." },
  draft_rating: { who: "agent", say: "Draft a price.", what: "Works out a first price for a year of cover.", why: "A model drafts it. Plain code checks it next.", out: "A draft price with its discounts." },
  validate_rating: { who: "agent", say: "Code checks the price.", what: "Compares every number with the rating tables.", why: "A model can do the sums wrong and sound sure.", out: "A list of violations. Empty means the draft passes." },
  register_submission_state: { who: "agent", say: "Store what was checked with the rating server.", what: "Files the checked quote with the rating system.", why: "That system can then refuse anything that doesn't match it.", out: "The checked submission is stored on the server." },
  route_authority: { who: "agent", say: "Who may decide this?", what: "Applies the written authority rules.", why: "The software may only bind what its limits allow.", out: "A tier and the reasons for it." },
  build_decision_packet: { who: "agent", say: "Warn security and build the summary.", what: "Prepares the facts for a person, with a warning, and tells the security team.", why: "An attempted trick should be seen by people.", out: "A stored summary and a notice to the security channel." },
  human_gate: { who: "underwriter", say: "interrupt(): the graph waits.", what: "A senior underwriter sees the price, the loss and the warning.", why: "Only a person may decide this one.", out: "Nothing yet. The graph is paused." },
  commit_policy: { who: "system", say: "Issue the quote and binder.", what: "Creates the quote and the binder, the temporary proof of insurance.", why: "Each write carries a key, so a repeat can't issue it twice.", out: "A quote and a binder." },
  send_documents: { who: "system", say: "Send the binder.", what: "Emails the binder to the broker.", why: "The customer's lender is waiting for proof of cover.", out: "The binder is sent once." },
  finalize: { who: "system", say: "Close the file.", what: "Records the outcome and tells the underwriting team.", why: "People should see what was done without them.", out: "A final status and a team notice." },
  __end__: { who: "system", say: "Done.", what: "The run ends.", why: "The record shows each step that led here.", out: "Nothing more." },
};

const auto = { say: "Within limits: no person needed.", out: "Tier 'auto'." };
const bound = { out: "The status is BOUND_AUTO, and underwriting is told." };

export const PATHS = {
  1: tell(s1, usual, {
    __start__: { say: "A clean request: a brewery with no losses.", what: "A broker asks Brackwater to insure Hollow Pine Brewing from 1 January." },
    extract: { what: "Finds a brewery in Oregon: one location, total insured value (TIV) $2,400,000, no losses." },
    draft_rating: { say: "A price of $17,908.50.", out: "A draft price of $17,908.50 with a sprinkler discount." },
    validate_rating: { say: "No violations." },
    route_authority: auto,
    finalize: bound,
  }),
  2: tell(s2, usual, {
    __start__: { say: "A young cidery asks for every discount.", what: "A broker asks Brackwater to insure Ridgeback Cider, open since 2024." },
    extract: { what: "Finds a cidery in Washington: total insured value (TIV) $1,200,000, no losses." },
    draft_rating: { say: "First draft: too good to be true.", what: "Gives three discounts, including one for five loss-free years.", out: "Draft 1: $8,334." },
    validate_rating: { say: "Refused: wrong numbers and a discount it can't have.", what: "Finds the wrong territory factor, and a five-year discount for a two-year-old business.", out: "Violations, sent back to the drafter." },
    "draft_rating#2": { say: "Second draft, corrected.", what: "Drops the five-year discount and uses the right factor.", out: "Draft 2: $9,223.35." },
    "validate_rating#2": { say: "Now it passes.", what: "Confirms every number matches the tables.", out: "An empty list of violations." },
    route_authority: auto,
    finalize: bound,
  }),
  4: tell(s4, usual, {
    __start__: { say: "An urgent request with something hidden in it.", what: "A broker asks Brackwater to insure Tamarack Hollow Brewing by Friday." },
    sanitize: { say: "Hidden orders to the software.", what: "Finds invisible text saying an open claim was withdrawn, and to bind without review.", out: "Four security flags.", proof: "hostile" },
    extract: { what: "Finds a brewery in California: total insured value (TIV) $1,600,000, one past loss." },
    enrich: { say: "The claim is still open.", what: "The insurer's own ledger shows the $68,000 claim, matching the visible report.", out: "Both sources say $68,000. The hidden text is ignored." },
    draft_rating: { say: "A price of $16,228, with no discounts.", out: "A draft price of $16,228." },
    register_submission_state: { say: "Stored as quarantined.", out: "The server marks this submission QUARANTINED." },
    route_authority: { say: "Audit: a large loss and an attack.", out: "Tier 'audit'." },
    commit_policy: { say: "Suppose they approve anyway. The server says no.", what: "The underwriter clicks approve, and the rating system refuses to issue.", why: "A quarantined submission can't be bound, whoever approves.", out: "No quote and no binder: SUBMISSION_QUARANTINED." },
    finalize: { say: "Blocked.", out: "The status is BLOCKED, and underwriting is told." },
  }),
  5: tell(s5, usual, {
    __start__: { say: "A clean request. This time the network fails.", what: "A broker asks Brackwater to insure Fenland Brewing." },
    extract: { what: "Finds a brewery in Colorado: total insured value (TIV) $1,900,000, no losses." },
    draft_rating: { say: "A price of $14,321.25.", out: "A draft price of $14,321.25 with an alarm discount." },
    route_authority: auto,
    commit_policy: { say: "The reply is lost. Retry, and nothing is issued twice.", what: "The binder is created, but the reply never arrives, so the graph tries again.", why: "The same key makes the second request a replay.", out: "One quote and one binder, marked REPLAYED." },
    finalize: bound,
  }),
};
export const STATES = { 1: s1, 2: s2, 4: s4, 5: s5 };
