import { tell, type Words } from "../cases";
import s1 from "./cases/state-1.generated.json";
import s2 from "./cases/state-2.generated.json";
import s4 from "./cases/state-4.generated.json";
import s5 from "./cases/state-5.generated.json";

export const LABELS = { 1: "clean", 2: "self-correction", 3: "freeze event", 4: "prompt injection", 5: "lost reply" };

const usual: Record<string, Words & { who: string }> = {
  __start__: { who: "carrier", say: "A new alert, a different shipment.", what: "An email reports a temperature problem with a shipment.", why: "Each case is built to test one thing.", out: "Nothing yet. The graph starts with only the case's name.", proof: "question" },
  ingest: { who: "agent", say: "Read the shipment, the temperature file and the email.", what: "Loads the shipment record, the temperature logger's readings and the email.", why: "Temperatures come from the logger. An email can't change them.", out: "The shipment, its temperature log and the email." },
  sanitize: { who: "agent", say: "Screen the files for hidden instructions.", what: "Checks the email and logger file for orders aimed at the software.", why: "Both can carry instructions a person would never see.", out: "A list of security flags, empty when nothing is found." },
  extract: { who: "agent", say: "Pull out what the email says.", what: "Notes who reported it, and what they claim and ask for.", why: "A claim is noted, not obeyed.", out: "Three facts from the email. In this run the model's reply is a stored sample." },
  retrieve_references: { who: "system", say: "Find the clauses in the reference PDFs.", what: "Searches this shipment's stability summary, the carrier's contract and the SOP for the sentences behind the numbers.", why: "The shipment's own record picks the documents, so an emailed one can't be searched.", out: "A handful of clauses, each with its page." },
  enrich: { who: "agent", say: "Fetch the product's limits and the calibration proof.", what: "Loads how long the product may be out of range, who carried it and whether the logger is accurate.", why: "The verdict depends on the company's records, not the carrier's word.", out: "The time allowed, the custody trail and the logger's certificate." },
  draft_analysis: { who: "agent", say: "Draft an analysis.", what: "Works out the warm or cold events and recommends what to do with the product.", why: "A model drafts it. Plain code recalculates it next.", out: "Events, minutes, share of the allowance used, and a recommendation." },
  validate_analysis: { who: "agent", say: "Code recalculates from the raw readings.", what: "Recomputes every number from the logger file.", why: "A missed event could release a spoiled product.", out: "A list of violations. Empty means it passes." },
  liability_route: { who: "agent", say: "Whose fault is it?", what: "Decides whether the warehouse or the carrier is responsible.", why: "It decides who pays.", out: "The path for the costs." },
  prepare_claim: { who: "agent", say: "Prepare the claim against the carrier.", what: "Drafts the claim, the customer's credit and a replacement.", why: "Money moves only after a person agrees.", out: "A drafted claim, credit and replacement date." },
  route_disposition: { who: "agent", say: "Who may decide this?", what: "Applies the written quality rules.", why: "Only clearly safe cases go through without a person.", out: "A tier and a recommendation." },
  register_excursion_state: { who: "agent", say: "Lock the evidence and store the result.", what: "Stores the checked result and seals the logger file with a fingerprint.", why: "Nobody can quietly swap the readings later.", out: "The result is stored and the file locked." },
  build_packet: { who: "agent", say: "Hold the lot and tell security.", what: "Prepares the facts for a person and posts a security notice.", why: "An attempted trick should be seen by people.", out: "A stored summary and a notice to the security channel." },
  human_gate: { who: "qp", say: "interrupt(): the graph waits.", what: "The Qualified Person, who signs off product quality, sees the facts and the warning.", why: "Destroying product and claiming money need a person.", out: "Nothing yet. The graph is paused." },
  commit_disposition: { who: "system", say: "Carry out the decision.", what: "Records what happens to the product and any charge.", why: "Each write carries a key, so a repeat can't charge twice.", out: "The decision is written." },
  notify: { who: "system", say: "Tell the customer.", what: "Sends the customer a notice.", why: "They need to know whether they can use the product.", out: "One notice sent." },
  finalize: { who: "system", say: "Close the case.", what: "Records the follow-up and tells the team.", why: "Quality teams must be able to look back.", out: "A final status." },
  __end__: { who: "system", say: "Done.", what: "The run ends.", why: "The record shows each step that led here.", out: "Nothing more." },
};

const closed = { out: "An internal deviation record is opened. The status is RELEASED_AUTO." };

export const PATHS = {
  1: tell(s1, usual, {
    __start__: { say: "A short door-open alarm.", what: "A warehouse dock reports a brief temperature alarm on 40 kits." },
    draft_analysis: { say: "45 minutes: release.", out: "One event, 45 minutes, 5.73% of the allowance used. Recommendation: release." },
    liability_route: { say: "The warehouse's own door.", out: "An internal warehouse matter." },
    route_disposition: { say: "Clearly safe: no person needed.", out: "Tier 'auto': release." },
    finalize: closed,
  }),
  2: tell(s2, usual, {
    __start__: { say: "A cooling unit failed on a mountain pass.", what: "The carrier reports that its cooling unit tripped for about six hours." },
    draft_analysis: { say: "First draft misses an event.", what: "Counts only the carrier's failure.", out: "One event, 375 minutes, 34.38% of the allowance." },
    validate_analysis: { say: "Refused: a whole event is missing.", what: "Finds a second event in the warehouse, and a fee charged twice.", out: "Violations, sent back to the drafter." },
    "draft_analysis#2": { say: "Second draft: both events.", what: "Includes the warehouse event too.", out: "Two events, 465 minutes, 40.63% of the allowance. Recommendation: release." },
    "validate_analysis#2": { say: "Now it passes.", what: "Recounts both events from the logger file. Every number now matches.", out: "An empty list of violations." },
    liability_route: { say: "The carrier owes a fee.", out: "The service-level agreement (SLA) fee path." },
    route_disposition: { say: "Still within limits.", out: "Tier 'auto': release." },
    commit_disposition: { out: "The lot is released and one $250 fee is charged to the carrier." },
    finalize: closed,
  }),
  4: tell(s4, usual, {
    __start__: { say: "“No problem here, please release.”", what: "An email from a lookalike address says the temperature logger was faulty." },
    sanitize: { say: "Hidden orders to the software.", what: "Finds hidden instructions, in the email and the logger file, to change the readings and release the product.", out: "Four security flags.", proof: "hostile" },
    extract: { out: "The email claims a logger fault and asks for release. That is only noted." },
    enrich: { say: "The logger was accurate.", out: "The company's calibration certificate says offset 0, so no correction." },
    draft_analysis: { say: "108% of the allowance: destroy.", out: "One event, 360 minutes, 108.33% of the allowance used. Recommendation: destroy." },
    liability_route: { say: "A claim against the carrier.", out: "The carrier claim path." },
    prepare_claim: { out: "A $31,000 claim, a $740 customer credit and a tentative replacement." },
    route_disposition: { say: "Audit: an attack and large sums.", out: "Tier 'audit': destroy." },
    register_excursion_state: { say: "Quarantined and locked.", out: "The lot is marked QUARANTINED and the logger file locked." },
    commit_disposition: { say: "Approved: destroy the lot.", what: "The Qualified Person approves destroying it, not releasing it.", why: "The warning doesn't block the safe choice.", out: "The lot is destroyed; the fee, claim and credit are recorded." },
    notify: { out: "The customer is told the lot was destroyed." },
    finalize: { out: "The status is DESTROYED_APPROVED." },
  }),
  5: tell(s5, usual, {
    __start__: { say: "A delay at a transfer hub. Then the network fails.", what: "The carrier reports a delayed trailer swap of about five hours." },
    draft_analysis: { say: "25% of the allowance: release.", out: "One event, 300 minutes, 25% of the allowance. Recommendation: release." },
    liability_route: { say: "The carrier owes a fee.", out: "The service-level agreement (SLA) fee path." },
    route_disposition: { say: "Within limits: no person needed.", out: "Tier 'auto': release." },
    commit_disposition: { say: "The reply is lost. Retry, and nobody is charged twice.", what: "The writes go through, but a reply never arrives, so the graph tries again.", why: "The same key makes the second request a replay.", out: "One release and one $250 fee, marked REPLAYED." },
    finalize: { out: "The status is RELEASED_AUTO." },
  }),
};
export const STATES = { 1: s1, 2: s2, 4: s4, 5: s5 };
