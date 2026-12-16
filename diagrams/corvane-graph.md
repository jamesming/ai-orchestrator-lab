# Corvane graph

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
graph TD;
	__start__([<p>__start__</p>]):::first
	ingest(ingest)
	sanitize(sanitize)
	extract(extract)
	enrich(enrich)
	retrieve_references(retrieve_references)
	draft_analysis(draft_analysis)
	validate_analysis(validate_analysis)
	liability_route(liability_route)
	prepare_claim(prepare_claim)
	route_disposition(route_disposition)
	register_excursion_state(register_excursion_state)
	commit_disposition(commit_disposition)
	notify(notify)
	finalize(finalize)
	build_packet(build_packet)
	human_gate(human_gate)
	await_lab(await_lab)
	reject_hold(reject_hold)
	__end__([<p>__end__</p>]):::last
	__start__ --> ingest;
	await_lab --> human_gate;
	build_packet --> human_gate;
	draft_analysis --> validate_analysis;
	enrich --> retrieve_references;
	extract --> enrich;
	finalize --> __end__;
	ingest --> sanitize;
	notify --> finalize;
	prepare_claim --> route_disposition;
	reject_hold --> __end__;
	retrieve_references --> draft_analysis;
	route_disposition --> register_excursion_state;
	sanitize --> extract;
	validate_analysis -.-> draft_analysis;
	validate_analysis -.-> liability_route;
	liability_route -.-> prepare_claim;
	liability_route -.-> route_disposition;
	register_excursion_state -.-> commit_disposition;
	register_excursion_state -.-> build_packet;
	human_gate -.-> commit_disposition;
	human_gate -.-> await_lab;
	human_gate -.-> reject_hold;
	commit_disposition -.-> notify;
	commit_disposition -.-> __end__;
	classDef default fill:#f2f0ff,line-height:1.2;
	classDef first fill-opacity:0;
	classDef last fill:#bfb6fc;
```
