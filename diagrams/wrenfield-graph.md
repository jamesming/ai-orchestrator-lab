# Wrenfield graph

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
graph TD;
	__start__([<p>__start__</p>]):::first
	load_context(load_context)
	sanitize(sanitize)
	rules_scan(rules_scan)
	retrieve_evidence(retrieve_evidence)
	investigation(investigation)
	check_evidence(check_evidence)
	record_abstentions(record_abstentions)
	draft_review(draft_review)
	validate_review(validate_review)
	route_authority(route_authority)
	register_review(register_review)
	prepare_packet(prepare_packet)
	human_gate(human_gate)
	apply_edit(apply_edit)
	reject_review(reject_review)
	commit_review(commit_review)
	__end__([<p>__end__</p>]):::last
	__start__ --> load_context;
	apply_edit --> validate_review;
	commit_review --> __end__;
	draft_review --> validate_review;
	investigation --> check_evidence;
	load_context --> sanitize;
	record_abstentions --> draft_review;
	reject_review --> __end__;
	retrieve_evidence --> investigation;
	route_authority --> register_review;
	sanitize --> rules_scan;
	rules_scan -.-> retrieve_evidence;
	check_evidence -.-> record_abstentions;
	check_evidence -.-> draft_review;
	validate_review -.-> draft_review;
	validate_review -.-> route_authority;
	register_review -.-> commit_review;
	register_review -.-> prepare_packet;
	prepare_packet -.-> commit_review;
	prepare_packet -.-> human_gate;
	human_gate -.-> commit_review;
	human_gate -.-> apply_edit;
	human_gate -.-> reject_review;
	human_gate -.-> human_gate;
	classDef default fill:#f2f0ff,line-height:1.2;
	classDef first fill-opacity:0;
	classDef last fill:#bfb6fc;
```
