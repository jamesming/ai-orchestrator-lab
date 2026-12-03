# Retry graph (Python)

```mermaid
---
config:
  flowchart:
    curve: linear
---
graph TD;
	__start__([<p>__start__</p>]):::first
	ask(ask)
	count(count)
	accept(accept)
	give_up(give_up)
	__end__([<p>__end__</p>]):::last
	__start__ --> ask;
	ask --> count;
	count -.-> accept;
	count -.-> ask;
	count -.-> give_up;
	accept --> __end__;
	give_up --> __end__;
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc

```
