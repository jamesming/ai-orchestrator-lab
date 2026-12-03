# Approval graph (Python)

```mermaid
---
config:
  flowchart:
    curve: linear
---
graph TD;
	__start__([<p>__start__</p>]):::first
	write(write)
	review(review)
	publish(publish)
	cancel(cancel)
	__end__([<p>__end__</p>]):::last
	__start__ --> write;
	review -.-> cancel;
	review -.-> publish;
	review -.-> write;
	write --> review;
	cancel --> __end__;
	publish --> __end__;
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc

```
