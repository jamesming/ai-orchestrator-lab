# Approval graph

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
graph TD;
	__start__([<p>__start__</p>]):::first
	write(write)
	review(review)
	publish(publish)
	cancel(cancel)
	__end__([<p>__end__</p>]):::last
	__start__ --> write;
	cancel --> __end__;
	publish --> __end__;
	write --> review;
	review -.-> publish;
	review -.-> cancel;
	review -.-> write;
	classDef default fill:#f2f0ff,line-height:1.2;
	classDef first fill-opacity:0;
	classDef last fill:#bfb6fc;
```
