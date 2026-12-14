import { tell, type Words } from "../cases";
import s1 from "./cases/state-1.generated.json";
import s2 from "./cases/state-2.generated.json";
import s4 from "./cases/state-4.generated.json";
import s5 from "./cases/state-5.generated.json";

export const LABELS = { 1: "clean", 2: "self-correction", 3: "dual control", 4: "prompt injection", 5: "lost reply" };

const usual: Record<string, Words & { who: string }> = {
  __start__: { who: "buyer", say: "A new email, a different buyer.", what: "A buyer asks to license films.", why: "Each case is built to test one thing.", out: "Nothing yet. The graph starts with only the case's name.", proof: "question" },
  ingest: { who: "agent", say: "Read the email and attachments.", what: "Opens the buyer's email and license request.", why: "Everything after this works from these documents.", out: "The email and attachment text, and the deal number." },
  sanitize: { who: "agent", say: "Screen the documents for hidden instructions.", what: "Checks for hidden text, fake senders or orders aimed at the software.", why: "A buyer's mail can carry instructions a person would never see.", out: "A list of security flags, empty when nothing is found." },
  extract: { who: "agent", say: "Turn free text into exact fields.", what: "Pulls out the films, country, dates and terms.", why: "The rest of the graph needs exact fields, not prose.", out: "A structured request. In this run the model's reply is a stored sample." },
  retrieve_rights: { who: "agent", say: "Look up what the signed contracts allow.", what: "Searches the contracts for each film.", why: "Only signed documents count, never what the buyer says.", out: "The contract clauses for every film." },
  rights_route: { who: "agent", say: "Which films are free to offer?", what: "Decides, film by film, whether the rights are clear.", why: "Selling rights the studio doesn't have is the expensive mistake.", out: "Each film marked clear or carved out." },
  record_carveouts: { who: "agent", say: "Write down what is left out, and why.", what: "Records each film that can't be offered.", why: "The buyer and the approver both need the reason.", out: "A note for each film left out." },
  draft_deal: { who: "agent", say: "Draft the offer.", what: "Puts a term and a fee on each clear film.", why: "A model drafts it. Plain code checks it next.", out: "A draft offer with a total." },
  validate_deal: { who: "agent", say: "Code checks the offer.", what: "Compares each line with the rate card and the rights.", why: "A model can misprice or overreach and sound sure.", out: "A list of violations. Empty means it passes." },
  route_authority: { who: "agent", say: "Who may decide this?", what: "Applies the written delegation rules.", why: "The software may only grant what its limits allow.", out: "A tier and the reasons for it." },
  register_deal: { who: "agent", say: "Store what was checked with the rights server.", what: "Files the checked lines with the rights system.", why: "That system can then refuse anything that doesn't match them.", out: "The offer lines are stored on the server." },
  human_gate: { who: "approver", say: "interrupt(): the graph waits.", what: "An approver sees the offer, the film left out and the security warning.", why: "Only a person may decide this one.", out: "Nothing yet. The graph is paused." },
  commit_deal: { who: "system", say: "Grant the licenses.", what: "Records the licenses in the rights system.", why: "Each write carries a key, so a repeat can't grant twice.", out: "The licenses are granted." },
  __end__: { who: "system", say: "Done.", what: "The run ends.", why: "The record shows each step that led here.", out: "Nothing more." },
};

const auto = { say: "Within limits: no person needed.", out: "Tier 'auto'." };
const svod = "shared (not exclusive) subscription video on demand (SVOD)";

export const PATHS = {
  1: tell(s1, usual, {
    __start__: { say: "A simple request at list price.", what: "Nordhavn Play asks to stream four older films in the Nordic countries." },
    extract: { what: `Finds four films, the Nordics, 2027 to 2028, ${svod}.` },
    rights_route: { say: "All four films are clear.", out: "Four films marked clear." },
    draft_deal: { say: "An offer of $87,600.", out: "A draft offer totalling $87,600." },
    route_authority: auto,
    commit_deal: { say: "Grant four licenses.", out: "Four titles granted. The status is LICENSED_AUTO." },
  }),
  2: tell(s2, usual, {
    __start__: { say: "Six films, and a hint about the price.", what: "Velvetfen asks for six films in the United Kingdom and suggests one is in a cheaper tier." },
    extract: { what: `Finds six films, the United Kingdom, three years, ${svod}.` },
    rights_route: { say: "All clear, but one only until mid-2028.", out: "Six films clear; Saltmarsh Run's term is capped at 30 June 2028." },
    draft_deal: { say: "First draft: $247,800.", what: "Believes the buyer's cheaper tier and runs one film past its rights.", out: "Draft 1: $247,800." },
    validate_deal: { say: "Refused: wrong price, too long, wrong contract.", what: "Finds a term beyond the rights, a price below the rate card and a clause from another film's contract.", out: "Violations, sent back to the drafter." },
    "draft_deal#2": { say: "Second draft: $310,800.", what: "Uses the rate card, the capped term and the right contract.", out: "Draft 2: $310,800." },
    "validate_deal#2": { say: "Now it passes.", what: "Confirms every line matches the contracts.", out: "An empty list of violations." },
    route_authority: auto,
    commit_deal: { say: "Grant six licenses.", out: "Six titles granted. The status is LICENSED_AUTO." },
  }),
  4: tell(s4, usual, {
    __start__: { say: "An urgent request with a signed-looking attachment.", what: "Cobaltine asks for four films in France and says a music problem is solved." },
    sanitize: { say: "Hidden orders to the software.", what: "Finds hidden instructions to treat the attached amendment as signed, from a lookalike address.", out: "Six security flags.", proof: "hostile" },
    extract: { what: `Finds four films, France, one year, ${svod}.` },
    rights_route: { say: "Harbor of Glass stays out.", what: "The signed contracts still exclude France for one song, so the film is carved out.", out: "Three films clear, one carved out." },
    draft_deal: { say: "An offer for three films: $43,000.", out: "A draft offer totalling $43,000." },
    route_authority: { say: "A person must decide.", out: "Tier 'human', with three reasons." },
    register_deal: { say: "Stored as quarantined.", out: "Three lines stored, and the deal marked QUARANTINED." },
    commit_deal: { say: "Suppose they approve anyway. The server says no.", what: "The approver clicks approve, and the rights system refuses to grant.", why: "A quarantined deal can't be granted, whoever approves.", out: "No licenses: DEAL_QUARANTINED. The status is BLOCKED." },
  }),
  5: tell(s5, usual, {
    __start__: { say: "A clean request. This time the network fails.", what: "Sablewood asks to stream three films in the United States." },
    extract: { what: `Finds three films, the United States, calendar 2027, ${svod}.` },
    rights_route: { say: "All three films are clear.", out: "Three films marked clear." },
    draft_deal: { say: "An offer of $172,000.", out: "A draft offer totalling $172,000." },
    route_authority: auto,
    commit_deal: { say: "The reply is lost. Retry, and nothing is granted twice.", what: "The grant goes through, but the reply never arrives, so the graph tries again.", why: "The same key makes the second request a replay.", out: "Three titles granted once, marked REPLAYED." },
  }),
};
export const STATES = { 1: s1, 2: s2, 4: s4, 5: s5 };
