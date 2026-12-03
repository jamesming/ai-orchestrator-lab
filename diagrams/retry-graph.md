# Retry graph

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
graph TD;
	__start__([<p>__start__</p>]):::first
	ask(ask)
	count(count)
	accept(accept)
	giveUp(giveUp)
	__end__([<p>__end__</p>]):::last
	__start__ --> ask;
	accept --> __end__;
	ask --> count;
	giveUp --> __end__;
	count -.-> accept;
	count -.-> ask;
	count -.-> giveUp;
	classDef default fill:#f2f0ff,line-height:1.2;
	classDef first fill-opacity:0;
	classDef last fill:#bfb6fc;
```
