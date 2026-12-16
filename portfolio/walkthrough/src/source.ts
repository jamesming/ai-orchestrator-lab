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
  rookhollow: {
    "ops.list_pods": "Lists a service's pods (its running copies) through the tool gateway, which asks the cluster's own API (application programming interface).",
    "ops.get_deploys": "Reads a service's release history through the tool gateway, from the deployment system.",
    "ops.get_logs": "Reads a service's recent log lines through the tool gateway, from the log store.",
    "ops.record_plan": "Writes the proposed plan into the gateway's own records and returns its fingerprint, so a later approval can be tied to that exact plan.",
    "ops.restart_pod": "Restarts one pod through the tool gateway, which asks the cluster to do it.",
    "ops.scale_service": "Changes how many copies of a service run, through the tool gateway.",
    "ops.rollback_deploy": "Rolls a service back to an earlier release through the deployment system. The gateway lets it happen once.",
    "ops.open_incident": "Opens an incident for a person in the company's on-call tool.",
    "ops.post_note": "Posts a note on the incident in the team's chat or on-call tool.",
  },
};

const code = (how: string, real: string, story?: string[]): Info => ({ how, real, story });
const plain = code("Plain code. No outside system.", "A rule the company's own software applies to data it already holds.");
const model = (what: string): Info => code("Asks the AI model.", `${what} In this demo run the reply is stored. With MOCK=0 the prompt goes to the model.`);
/** For a step the lesson never connects to a model: nothing is sent, in any run. */
const stored = (would: string): Info => code("A stored reply stands in for the model.", `No prompt is sent. In a real company, an AI model would ${would}.`);
const person: Info = code("Waits for a person.", "An approval screen or task queue where the right person sees the packet and answers.");

/** Nodes that make no tool call. */
const NODES: Record<string, Record<string, Info>> = {
  wrenfield: {
    __trigger__: code("Sends the request.", "The clinician presses a button on the patient's chart in the electronic health record (EHR). The screen sends the request with the clinician's token. In this demo a script plays the screen."),
    __door__: code("Plain code. No outside system.", "The server's own access check: who is asking, and may they ask for this. In this demo it is the same two functions the Agent Server runs on every request."),
    __who__: code("Stamps who, which chart and what to call it.", "The server asks the login service who the token belongs to (the practice and the clinician), checks the open chart's patient against that practice's own patients, and mints the review ID. In this demo the token table is a small file and the patients are in seed.json."),
    __run__: code("Starts the graph.", "The server turns an allowed request into one review and calls the graph with it. In this demo the script that plays the screen also starts the graph."),
    __start__: code("The run starter calls the graph.", "The graph is called with the case's name and the practice, clinician, patient and review ID the server stamped. What is in the chart is loaded by the first node."),
    load_context: code("Reads the case data directly.", "In real life the chart system answers a query for this one patient. In this demo it is read from fixture files. The story and the files are under ⤢.", [
      "The clinician opens the patient's visit on their electronic health record (EHR) screen. The screen knows who is signed in, which practice they work for and which patient is open.",
      "The chart system holds that one patient's record: problems, medicines, lab results, claims and the clinic's own notes. Labs arrive from the lab as messages and reports (PDFs).",
      "Outside records arrive separately. An outside specialist faxes the echo report as a scanned picture, and the fax vendor's text-recognition (OCR) service turns it into searchable text.",
      "The patient's own forms (the pre-visit form and a depression questionnaire) come in through the patient portal as PDFs.",
      "load_context puts who is signed in and this one patient's problems, medicines, labs and claims in the shared folder. It does not read the notes, the fax or the forms: the agent searches those later, when it investigates.",
      "In this demo the patient's record is read from seed.json. Who is signed in arrived with the run (the server stamped it from the token), never from case.json. The real files behind them are shown below.",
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
    __trigger__: code("Delivers the email.", "A sender's mail server hands the message to the company's mail server, which puts it in the submissions mailbox. In this demo a script plays the mail server and delivers the real .eml file."),
    __door__: code("Plain code. No outside system.", "A mail filter in front of the mailbox. It checks the addressee, size and attachment types, and whether this Message-ID was seen before. In this demo it is real code reading the real message."),
    __who__: code("Looks the broker up and numbers the submission.", "A query against the policy-admin system's broker table by the sender's domain, the email's own Date header for the time, and the submission desk's numbering for the ID. In this demo it is real code against the real database."),
    __run__: code("Starts the graph.", "A small service that turns each new message into one run and calls the graph with it. In this demo the script that delivers the email also starts the graph."),
    __start__: code("The run starter calls the graph.", "The graph is called with the case's name, the submission ID and the received time by the step before. The email itself is loaded by the first node."),
    ingest: code("Reads the email and attachments directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "A broker emails the submissions mailbox and attaches the application as a PDF (Portable Document Format file).",
      "The company's mail server stores it as a standard email file. No AI is involved.",
      "A mail connector (comms-mcp in the design) opens the message and pulls the text out of each PDF.",
      "The intake step looks the sender up among the known brokers, numbers the submission and records when it arrived (the email's own Date header).",
      "ingest receives the email text, the attachment text, the submission number and the arrival time, and puts them in the shared folder.",
      "In this demo the plain-text copies of the email and PDFs are read straight from files. The submission number and arrival time are still found by the lookup, never read from case.json.",
    ]),
    sanitize: plain,
    extract: model("Turns the application text into typed fields."),
    place_tentative_slot: code("Pretends to hold an inspector slot.", "A call to the inspector scheduling system. Here it is only pretended."),
    draft_rating: stored("draft the price"),
    validate_rating: plain,
    route_authority: plain,
    human_gate: person,
    apply_human_edit: code("A person's edit.", "The senior underwriter changes the draft on the approval screen."),
    __end__: code("The run ends.", "Anything approved or within limits is already written to the policy administration system. Nothing else is."),
  },
  larkmoor: {
    __trigger__: code("Delivers the email.", "A buyer's mail server hands the message to the company's mail server, which puts it in the licensing mailbox. In this demo a script plays the mail server and delivers the real .eml file."),
    __door__: code("Plain code. No outside system.", "A mail filter in front of the mailbox. It checks the addressee, size and attachment types, and whether this Message-ID was seen before. In this demo it is real code reading the real message."),
    __who__: code("Looks the buyer up.", "A query against the deal desk's licensee table. The subject's request number (NHP-2611) gives the buyer's code, the table gives the licensee ID, and the sender's domain is checked against that licensee's verified domains. In this demo it is real code against the real database."),
    __run__: code("Starts the graph.", "A small service that turns each new message into one run and calls the graph with it. In this demo the script that delivers the email also starts the graph."),
    __start__: code("The run starter calls the graph.", "The graph is called with the case's name and the licensee ID the lookup found. The email itself is loaded by the first node."),
    ingest: code("Reads the email and attachment directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "A buyer writes to the licensing mailbox and attaches a term sheet as a PDF (Portable Document Format file).",
      "The company's mail server stores it as a standard email file (.eml). No AI is involved.",
      "A mail connector (comms-mcp in the design) opens the message, decodes the PDF and pulls out its text.",
      "Before the graph starts, a lookup finds the buyer: the request number in the subject gives the buyer's code, and the licensee table gives the ID, here LIC-BWS. The sender's domain is checked against that buyer's verified domains.",
      "ingest receives the email text and the attachment text and puts them in the shared folder. The buyer's ID arrived with the run.",
      "In this demo the connector steps are skipped: plain-text copies of the email and PDF are read from files. The buyer's ID is still looked up, never read from case.json.",
    ]),
    sanitize: plain,
    extract: model("Turns the free text into exact fields."),
    rights_route: plain,
    record_carveouts: plain,
    draft_deal: stored("propose the fees"),
    validate_deal: plain,
    route_authority: plain,
    human_gate: person,
    send_counter: code("Pretends to send a counter-offer.", "An email to the buyer's licensing team. Here it is only recorded."),
    decline: code("Marks the deal declined.", "The deal desk tells the buyer no and releases the hold on the films."),
    __end__: code("The run ends.", "Anything approved or within limits is already written to the rights management system. Nothing else is."),
  },
  corvane: {
    __trigger__: code("Delivers the email.", "A sender's mail server hands the message to the company's mail server, which puts it in the excursions mailbox. In this demo a script plays the mail server and delivers the real .eml file."),
    __door__: code("Plain code. No outside system.", "A mail filter in front of the mailbox. It checks the addressee, size and attachment types, and whether this Message-ID was seen before. In this demo it is real code reading the real message."),
    __who__: code("Looks the shipment up.", "A query against the shipment ledger by the shipment number in the subject, which also checks the quoted logger against the one the ledger says rode on it. In this demo it is real code against the real ledger."),
    __run__: code("Starts the graph.", "A small service that turns each new message into one run and calls the graph with it. In this demo the script that delivers the email also starts the graph."),
    __start__: code("The run starter calls the graph.", "The graph is called with the case's name and the shipment ID the lookup found. The email itself is loaded by the first node."),
    ingest: code("Reads the shipment, the logger file and the email directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "The carrier's exceptions desk emails the excursions mailbox about a shipment that went out of temperature range.",
      "The company's mail server stores it as a standard email file. No AI is involved.",
      "The temperature logger's data file (a CSV of readings) comes from the logger vendor's system. It is a separate file from the email.",
      "The shipment itself is looked up in the company's shipping ledger by its shipment number.",
      "ingest receives the email, the logger readings and the ledger's shipment record, and puts them in the shared folder.",
      "In this demo the email and logger file are read from files. The shipment number is still found by the lookup, never read from case.json. The ledger is a real SQLite database.",
    ]),
    sanitize: plain,
    extract: model("Turns the carrier's email into a few signals."),
    draft_analysis: stored("propose the excursion numbers and the disposition"),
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
    __trigger__: code("Reads the billing system.", "The time-and-billing system closes the month and writes each matter's pre-bill (draft invoice) as PENDING_REVIEW. In this demo the script reads the real billing database, read-only."),
    __door__: code("Plain code and a table of ids.", "A scheduler that runs every morning, asks billing what is ready, and skips any pre-bill it already started. In this demo a script plays one tick."),
    __run__: code("Starts the graph.", "A small service that turns each new pre-bill into one run and calls the graph with it. In this demo the script that plays the tick also starts the graph."),
    __start__: code("The run starter calls the graph.", "The graph is called with the case's name and the pre-bill ID the billing system returned. The pre-bill and the email are loaded by the first node."),
    ingest: code("Reads the pre-bill and the email thread directly.", "In real life a mail connector fetches it. In this demo it is read from fixture files. The story is under ⤢.", [
      "The billing system's scheduler reports that a month-end pre-bill (draft invoice) is ready. That names the pre-bill.",
      "The pre-bill's time entries and expenses are read from the time-and-billing system.",
      "Separately, the matter's email thread sits in the firm's mail server as standard email. No AI is involved.",
      "A mail connector (comms-mcp in the design) opens the thread and pulls the text out of any attachments.",
      "ingest receives the pre-bill, the email thread and the attachment text, and puts them in the shared folder.",
      "In this demo the email is read from files. The pre-bill number is the one the billing system returned to the scheduler, never read from case.json. The billing system is a real SQLite database.",
    ]),
    sanitize: plain,
    extract: model("Turns the client's email into a few signals."),
    draft_invoice: stored("write the invoice lines"),
    validate_invoice: plain,
    budget_route: plain,
    draft_budget_request: stored("draft the request for more budget"),
    route_submission: plain,
    human_gate: person,
    apply_edit: code("A person's edit.", "The billing partner writes entries off on the approval screen."),
    send_budget_request: code("Pretends to email the client.", "An email to the client's contact on file asking for more budget. Here it is only recorded."),
    reject_invoice: code("Marks the invoice rejected.", "The billing coordinator is told to rework the pre-bill."),
    __end__: code("The run ends.", "Anything approved or within limits is already written to the time-and-billing system. Nothing else is."),
  },
  rookhollow: {
    __trigger__: code("Signs and sends the alert.", "A monitoring tool such as Datadog or Prometheus fires a rule and POSTs the alert, signed with a secret it shares with the company, to the alert address. In this demo a script plays the monitor."),
    __door__: code("Plain code. No outside system.", "A small web service in front of the queue. It checks the signature and the shape of the message and answers at once. In this demo it is a real local web server."),
    __queue__: code("A database table.", "A Postgres table of runs. A unique index on the open ones is what turns 200 alerts for one fault into one run."),
    __worker__: code("Takes a job from the queue.", "A worker process that claims the next run with a lease and starts the graph. In this demo the worker runs in the same process as the script."),
    __start__: code("The worker calls the graph.", "The graph is called with the case's name by the worker in the step before. The alert itself reaches the graph later, when load_context asks for it."),
    sanitize: plain,
    investigate: model("Chooses what to read next, and sums up what it found."),
    plan_actions: model("Proposes the typed actions."),
    validate_plan: plain,
    route_authority: plain,
    human_gate: person,
    __end__: code("The run ends.", "Anything allowed is already done on the cluster and written in the audit chain. Nothing else is."),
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
