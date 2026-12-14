// "Where it comes from": the tool call a node makes (recorded from the real run), or what the node does when it makes none.
// Acronyms are spelled out for readers who don't know them. One sentence per tool and per node, not per step.
type Info = { how: string; real: string; story?: string[] };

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
  corvane: {
    "cold.get_calibration": "Reads the logger's calibration certificate (and its offset) from the cold-chain company's quality records.",
    "cold.register_excursion_state": "Stores the checked analysis and the risk tier in the ledger (the company's quality and shipping system), so later writes can only follow that stored record.",
    "cold.lock_logger_record": "Fingerprints the logger's data file in the telemetry system, so nobody can later claim it was edited.",
    "cold.hold_lot": "Puts the lot on hold in the ledger, so it can't ship or be used.",
    "cold.place_tentative_replacement": "Pencils in a replacement shipment in the shipping system. It can be cancelled.",
    "cold.record_decision_packet": "Saves the decision packet in the quality team's review queue.",
    "cold.post_slack_notice": "Posts a notice in the team's Slack channel.",
    "cold.set_disposition": "Records the lot's final decision in the ledger. The ledger can refuse it.",
    "cold.file_carrier_chargeback": "Files a service-level chargeback against the carrier in the ledger.",
    "cold.file_carrier_claim": "Files the product claim against the carrier in the ledger.",
    "cold.issue_customer_credit": "Issues the customer's credit note in the ledger.",
    "cold.confirm_replacement_shipment": "Turns the pencilled-in replacement into a real shipment in the shipping system.",
    "cold.notify_customer": "Sends the customer a notice through the company's mail system.",
    "cold.open_deviation": "Opens an internal deviation (a quality record of something that went wrong in the company's own custody) in the ledger.",
  },
  fellwright: {
    "billing.get_verified_ocg": "Reads the client's verified OCG (outside counsel guidelines: its rule book for bills) from the firm's time-and-billing system.",
    "billing.register_invoice_state": "Stores the checked invoice in the time-and-billing system, so that submitting later can only use that stored copy.",
    "billing.submit_invoice": "Submits the stored invoice to the client's e-billing portal (the client's own website for receiving law-firm bills). It can only happen once.",
  },
};

const code = (how: string, real: string, story?: string[]): Info => ({ how, real, story });
const plain = code("Plain code. No outside system.", "A rule the company's own software applies to data it already holds.");
const model = (what: string): Info => code("Asks the AI model.", `${what} In this demo the reply is canned. In real life it is a call to an AI model service.`);
const person: Info = code("Waits for a person.", "An approval screen or task queue where the right person sees the packet and answers.");

/** Nodes that make no tool call. */
const NODES: Record<string, Record<string, Info>> = {
  wrenfield: {
    __start__: code("A request arrives.", "The clinician asks from their electronic health record (EHR) screen."),
    load_context: code("Reads the case data directly.", "In real life the chart system answers a query for this one patient. In this demo it is read from fixture files. The story and the files are under ⤢.", [
      "The clinician opens the patient's visit on their electronic health record (EHR) screen. The screen knows who is signed in, which practice they work for and which patient is open.",
      "The chart system holds that one patient's record: problems, medicines, lab results, claims and the clinic's own notes. Labs arrive from the lab as messages and reports (PDFs).",
      "Outside records arrive separately. An outside specialist faxes the echo report as a scanned picture, and the fax vendor's text-recognition (OCR) service turns it into searchable text.",
      "The patient's own forms (the pre-visit form and a depression questionnaire) come in through the patient portal as PDFs.",
      "load_context puts who is signed in and this one patient's problems, medicines, labs and claims in the shared folder. It does not read the notes, the fax or the forms: the agent searches those later, when it investigates.",
      "In this demo case.json supplies who is signed in, and the patient's record is read from seed.json. The real files behind them are shown below.",
    ]),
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
    retrieve_evidence: plain,
    supervisor: model("Picks which specialist looks next."),
    chart_agent: model("Decides what to look up in this patient's notes."),
    guideline_agent: model("Decides what to look up in the guidelines."),
    commit_review: plain,
    __end__: code("The run ends.", "Anything approved is already written to the electronic health record (EHR). Nothing else is."),
  },
  brackwater: {
    __start__: code("An email arrives.", "A broker emails the submissions mailbox."),
    ingest: code("Reads the email and attachments directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "A broker emails the submissions mailbox and attaches the application as a PDF (Portable Document Format file).",
      "The company's mail server stores it as a standard email file. No AI is involved.",
      "A mail connector (comms-mcp in the design) opens the message and pulls the text out of each PDF.",
      "The intake step gives the submission a number and records when it arrived.",
      "ingest receives the email text, the attachment text, the submission number and the arrival time, and puts them in the shared folder.",
      "In this demo the plain-text copies of the email and PDFs are read straight from files, and case.json supplies the submission number and arrival time.",
    ]),
    sanitize: plain,
    extract: model("Turns the application text into typed fields."),
    place_tentative_slot: code("Pretends to hold an inspector slot.", "A call to the inspector scheduling system. Here it is only pretended."),
    draft_rating: model("Drafts the price."),
    validate_rating: plain,
    route_authority: plain,
    human_gate: person,
    apply_human_edit: code("A person's edit.", "The senior underwriter changes the draft on the approval screen."),
    __end__: code("The run ends.", "Anything approved or within limits is already written to the policy administration system. Nothing else is."),
  },
  larkmoor: {
    __start__: code("An email arrives.", "A buyer emails the licensing mailbox."),
    ingest: code("Reads the email and attachment directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "A buyer writes to the licensing mailbox and attaches a term sheet as a PDF (Portable Document Format file).",
      "The company's mail server stores it as a standard email file (.eml). No AI is involved.",
      "A mail connector (comms-mcp in the design) opens the message, decodes the PDF and pulls out its text.",
      "A lookup matches the sender's address to a known buyer, here LIC-BWS. The buyer's identity never comes from reading the email's words.",
      "ingest receives the email text, the attachment text and the buyer's ID, and puts them in the shared folder.",
      "In this demo steps 2 to 4 are skipped: plain-text copies of the email and PDF are read from files, and case.json supplies the buyer's ID.",
    ]),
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
    __end__: code("The run ends.", "Anything approved or within limits is already written to the rights management system. Nothing else is."),
  },
  corvane: {
    __start__: code("An email arrives.", "The carrier's exceptions desk emails the cold-chain company's excursions mailbox."),
    ingest: code("Reads the shipment, the logger file and the email directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "The carrier's exceptions desk emails the excursions mailbox about a shipment that went out of temperature range.",
      "The company's mail server stores it as a standard email file. No AI is involved.",
      "The temperature logger's data file (a CSV of readings) comes from the logger vendor's system. It is a separate file from the email.",
      "The shipment itself is looked up in the company's shipping ledger by its shipment number.",
      "ingest receives the email, the logger readings and the ledger's shipment record, and puts them in the shared folder.",
      "In this demo the email and logger file are read from files, and case.json supplies the shipment number. The ledger is a real SQLite database.",
    ]),
    sanitize: plain,
    extract: model("Turns the carrier's email into a few signals."),
    draft_analysis: model("Proposes the excursion numbers and the disposition."),
    validate_analysis: plain,
    liability_route: plain,
    prepare_claim: plain,
    route_disposition: plain,
    human_gate: person,
    await_lab: code("Marks the case as waiting for the lab.", "The quality team sends a sample to the lab. The lot stays on hold."),
    reject_hold: code("Marks the lot as held.", "The Qualified Person's rejection is recorded and the lot stays on hold for people to sort out."),
    finalize: code("Opens an internal record only when needed.", "A deviation (an internal quality record) is opened only for events in the company's own custody."),
    __end__: code("The run ends.", "Anything approved or within limits is already written to the ledger. Nothing else is."),
  },
  fellwright: {
    __start__: code("An invoice is ready.", "The billing system's scheduler reports that a month-end pre-bill (draft invoice) is ready for review."),
    ingest: code("Reads the pre-bill and the email thread directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "The billing system's scheduler reports that a month-end pre-bill (draft invoice) is ready. That names the pre-bill.",
      "The pre-bill's time entries and expenses are read from the time-and-billing system.",
      "Separately, the matter's email thread sits in the firm's mail server as standard email. No AI is involved.",
      "A mail connector (comms-mcp in the design) opens the thread and pulls the text out of any attachments.",
      "ingest receives the pre-bill, the email thread and the attachment text, and puts them in the shared folder.",
      "In this demo the email is read from files, and case.json supplies the pre-bill number. The billing system is a real SQLite database.",
    ]),
    sanitize: plain,
    extract: model("Turns the client's email into a few signals."),
    draft_invoice: model("Writes the invoice lines."),
    validate_invoice: plain,
    budget_route: plain,
    draft_budget_request: model("Drafts the request for more budget."),
    route_submission: plain,
    human_gate: person,
    apply_edit: code("A person's edit.", "The billing partner writes entries off on the approval screen."),
    send_budget_request: code("Pretends to email the client.", "An email to the client's contact on file asking for more budget. Here it is only recorded."),
    reject_invoice: code("Marks the invoice rejected.", "The billing coordinator is told to rework the pre-bill."),
    __end__: code("The run ends.", "Anything approved or within limits is already written to the time-and-billing system. Nothing else is."),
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
      story: [] as string[],
      perCall: names.map((n) => ({ name: n, server: n.split(".")[0], real: TOOLS[company]?.[n] })),
    };
  }
  const info = NODES[company]?.[node];
  return { lead: info?.how ?? "", real: info ? [info.real] : [], story: info?.story ?? [], perCall: [] as { name: string; server: string; real?: string }[] };
}

/** How to say what a server is, with the acronym spelled out. */
export const serverNote = (server: string) => `the ${server} MCP (Model Context Protocol) server`;
