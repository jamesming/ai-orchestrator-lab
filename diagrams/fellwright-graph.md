# Fellwright graph

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
graph TD;
	__start__([<p>__start__</p>]):::first
	ingest(ingest)
	sanitize(sanitize)
	extract(extract)
	enrich(enrich)
	retrieve_guidelines(retrieve_guidelines)
	draft_invoice(draft_invoice)
	validate_invoice(validate_invoice)
	budget_route(budget_route)
	draft_budget_request(draft_budget_request)
	route_submission(route_submission)
	register_invoice(register_invoice)
	commit_invoice(commit_invoice)
	human_gate(human_gate)
	apply_edit(apply_edit)
	send_budget_request(send_budget_request)
	reject_invoice(reject_invoice)
	__end__([<p>__end__</p>]):::last
	__start__ --> ingest;
	apply_edit --> validate_invoice;
	draft_budget_request --> route_submission;
	draft_invoice --> validate_invoice;
	enrich --> retrieve_guidelines;
	extract --> enrich;
	ingest --> sanitize;
	reject_invoice --> __end__;
	retrieve_guidelines --> draft_invoice;
	route_submission --> register_invoice;
	sanitize --> extract;
	send_budget_request --> __end__;
	validate_invoice -.-> draft_invoice;
	validate_invoice -.-> budget_route;
	budget_route -.-> draft_budget_request;
	budget_route -.-> route_submission;
	register_invoice -.-> commit_invoice;
	register_invoice -.-> human_gate;
	human_gate -.-> commit_invoice;
	human_gate -.-> send_budget_request;
	human_gate -.-> apply_edit;
	human_gate -.-> reject_invoice;
	commit_invoice -.-> send_budget_request;
	commit_invoice -.-> __end__;
	classDef default fill:#f2f0ff,line-height:1.2;
	classDef first fill-opacity:0;
	classDef last fill:#bfb6fc;
```
