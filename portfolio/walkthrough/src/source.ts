// "Where it comes from": the tool call a node makes (recorded from the real run), or what the node does when it makes none.
// Acronyms are spelled out for readers who don't know them. One sentence per tool and per node, not per step.
type Info = { how: string; real: string };

/** What a recorded tool call stands for in a real company. Key: server.tool */
const TOOLS: Record<string, Record<string, string>> = {
  wrenfield: {
    "chart.search_chart": "Searches this one patient's notes in the clinic's electronic health record (EHR).",
    "chart.search_guidelines": "Searches the shared library of published clinical guidelines.",
    "chart.register_review": "Stores the checked draft in the chart system, so later writes can only use that stored copy.",
    "chart.place_orders": "Places the lab order in the electronic health record (EHR).",
    "chart.update_problem_list": "Changes the patient's problem list in the electronic health record (EHR).",
    "chart.sign_addendum": "Signs an addendum on the patient's note in the electronic health record (EHR).",
    "chart.post_alert": "Alerts the privacy and security team.",
    "chart.get_chunk": "Fetches one note or guideline line by its ID from the chart system.",
  },
  brackwater: {
    "rating.get_prior_claims": "Looks up the insurer's own claim history for this business in its claims database.",
    "rating.get_inspection_history": "Looks up past site inspections in the loss-control inspection records.",
    "rating.register_submission_state": "Stores the checked draft in the rating system, so approvals can be checked against that stored copy.",
    "rating.record_decision_packet": "Saves the decision packet in the policy administration system's review queue.",
    "rating.issue_quote": "Issues the quote in the rating and policy administration system.",
    "rating.issue_binder": "Issues the binder (the document that starts cover) in the policy administration system.",
    "comms.post_slack_notice": "Posts a notice in the team's Slack channel.",
    "comms.send_to_broker": "Emails the document to the broker through the company's mail system.",
  },
  larkmoor: {
    "rights.search_contracts": "Searches the signed contracts in the CLM (contract lifecycle management) system's search index.",
    "rights.register_deal_state": "Stores the checked deal in the rights management system, marked not yet granted.",
    "rights.grant_license": "Grants the licence in the rights management system. It can only happen once.",
  },
};

const code = (how: string, real: string): Info => ({ how, real });
const plain = code("Plain code. No outside system.", "A rule the company's own software applies to data it already holds.");
const model = (what: string): Info => code("Asks the AI model.", `${what} In this demo the reply is canned. In real life it is a call to an AI model service.`);
const person: Info = code("Waits for a person.", "An approval screen or task queue where the right person sees the packet and answers.");

/** Nodes that make no tool call. */
const NODES: Record<string, Record<string, Info>> = {
  wrenfield: {
    __start__: code("A request arrives.", "The clinician asks from their electronic health record (EHR) screen."),
    load_context: code("Reads the case data directly.", "A query to the electronic health record (EHR) for this one patient and practice."),
    sanitize: plain,
    rules_scan: plain,
    investigate: model("Decides what to look up next."),
    check_evidence: plain,
    record_abstentions: plain,
    draft_review: model("Writes the proposed review."),
    validate_review: plain,
    route_authority: plain,
    prepare_packet: plain,
    human_gate: person,
    apply_edit: code("A person's edit.", "The clinician changes the draft on the approval screen."),
    reject_review: plain,
    run_tool: plain,
    commit_review: plain,
    __end__: code("The run ends.", "The result is already written to the electronic health record (EHR)."),
  },
  brackwater: {
    __start__: code("An email arrives.", "A broker emails the submissions mailbox."),
    ingest: code("Reads the email and attachments directly.", "The company's mail system delivers the broker's email and PDFs (Portable Document Format files)."),
    sanitize: plain,
    extract: model("Turns the application text into typed fields."),
    place_tentative_slot: code("Pretends to hold an inspector slot.", "A call to the inspector scheduling system. Here it is only pretended."),
    draft_rating: model("Drafts the price."),
    validate_rating: plain,
    route_authority: plain,
    human_gate: person,
    apply_human_edit: code("A person's edit.", "The senior underwriter changes the draft on the approval screen."),
    __end__: code("The run ends.", "The result is already written to the policy administration system."),
  },
  larkmoor: {
    __start__: code("An email arrives.", "A buyer emails the licensing mailbox."),
    ingest: code("Reads the email and attachment directly.", "The company's mail system delivers the buyer's email and attachment."),
    sanitize: plain,
    extract: model("Turns the free text into exact fields."),
    rights_route: plain,
    record_carveouts: plain,
    draft_deal: model("Proposes the fees."),
    validate_deal: plain,
    route_authority: plain,
    human_gate: person,
    send_counter: code("Pretends to send a counter-offer.", "An email to the buyer's licensing team. Here it is only recorded."),
    decline: code("Marks the deal declined.", "The deal desk tells the buyer no and releases the hold on the films."),
    __end__: code("The run ends.", "The result is already written to the rights management system."),
  },
};

export type SourceCall = { server: string; tool: string };

/** The lines for the "Where it comes from" column: a short version for the strip, and one entry per tool call for the expanded view. */
export function sourceOf(company: string, node: string, calls: SourceCall[] = []) {
  if (calls.length) {
    const names = [...new Set(calls.map((c) => `${c.server}.${c.tool}`))];
    const times = (name: string) => calls.filter((c) => `${c.server}.${c.tool}` === name).length;
    const real = names.map((n) => TOOLS[company]?.[n]).filter((x): x is string => !!x);
    return {
      lead: `Tool call${names.length > 1 ? "s" : ""}: ${names.map((n) => n + (times(n) > 1 ? ` × ${times(n)}` : "")).join(", ")}.`,
      real,
      perCall: names.map((n) => ({ name: n, server: n.split(".")[0], real: TOOLS[company]?.[n] })),
    };
  }
  const info = NODES[company]?.[node];
  return { lead: info?.how ?? "", real: info ? [info.real] : [], perCall: [] as { name: string; server: string; real?: string }[] };
}

/** How to say what a server is, with the acronym spelled out. */
export const serverNote = (server: string) => `the ${server} MCP (Model Context Protocol) server`;
