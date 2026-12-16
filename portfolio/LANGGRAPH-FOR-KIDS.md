# What is LangGraph? 🗺️🤖

![What is LangGraph?](images/langgraph/what-is-langgraph.png)

## The short answer

**LangGraph is a toolkit for building AI helpers that do big jobs, step by step.**

Imagine you ask a robot to do something big, like "plan my whole birthday party." If you give it one giant instruction and hope for the best, it might forget things, make math mistakes, or spend money you didn't want it to spend.

LangGraph fixes that by giving the robot a **map**, like a board game. The map shows every stop, every path, and every place where the robot has to stop and ask a person.

## A chain vs. a graph

- **A chain** is like a train track: one straight line. Step 1, then 2, then 3. No choices, and no going back to fix a mistake.
- **A graph** is like a board-game map. Paths can **split** ("is this a big job or a small job?"), **loop back** ("oops, let me fix that"), and **pause** ("wait for a grown-up").

Real jobs need choices and second tries, so they need a graph.

## The 8 big ideas

| # | Kid name | Real name | What it means |
|---|---|---|---|
| 1 | 🗺️ **The map** | Graph | The whole plan, drawn as stops and paths. The robot goes from START to END. |
| 2 | 🪨 **Stops** | Node | Each stop does one small job, like "read the email" or "check the math." |
| 3 | ➡️ **Paths** | Edge | Arrows that say which stop comes next. |
| 4 | 🎒 **The backpack** | State | Everything the robot has found out so far travels with it from stop to stop. |
| 5 | 🔀 **Forks in the road** | Conditional edge | The robot looks in its backpack and picks a road: small job, or big job? |
| 6 | 🔁 **Try again** | Cycle (loop) | If a checker finds a mistake, the path loops back so the robot can fix it. You set a limit, like 3 tries, so it never loops forever. |
| 7 | 🔖 **The bookmark** | Checkpointer | After every stop, the backpack is saved. If the computer crashes, the robot picks up where it left off. |
| 8 | 🛑 **Ask a grown-up** | `interrupt()` | The robot pauses and waits, even for days, until a person says "yes" or "no." |

## A story: the lemonade stand robot 🍋

Let's say a robot runs a lemonade stand and someone orders 100 cups for a party.

1. **Stop: read the order.** It puts "100 cups, Saturday" in its backpack.
2. **Stop: work out the price.** 100 cups × $1 = $100.
3. **Stop: the checker.** A careful checker re-does the math. If the robot wrote $10 by mistake, the path **loops back** and it tries again.
4. **Fork: big order or small order?** Small orders go straight through. 100 cups is big, so it takes the other road.
5. **Stop sign: ask a grown-up.** The robot **pauses** and asks, "Is it OK to buy 100 lemons?"
6. 🔖 While it waits, the **bookmark** saves everything. Even if the computer turns off overnight, nothing is lost.
7. The grown-up says **yes**, so the robot buys the lemons and goes to **END**. 🎉

*(Making sure the lemons are only bought once, even after a crash, is a trick you add on top: you give each purchase a ticket number. All the case studies here do that.)*

## One more big idea: the library helper (RAG) 📚

![A robot in a library with a magnifying glass](images/rag/raw/hero.png)

*Painted by Krea-2 Turbo (on-device). No words in the picture.*

Say you ask the robot a question about **your** school: "What time is the bake sale?" The robot has never been to your school, so it doesn't know. If it guesses, it might sound very sure and be very wrong.

So before answering, the robot does three things:

1. **It runs to the library** and grabs the three cards that look most helpful. That's *retrieval*, which just means finding.
2. **It reads only those cards** and writes its answer from them. That's *generation*, which means writing.
3. **It points to the card** it used: "Card 7 told me." A grown-up rule then checks that card 7 really was in the pile the robot grabbed. If the robot made up a card, the rule catches it.

That whole trick is called **RAG** (Retrieval-Augmented Generation). It means: *look it up first, then answer from what you found.*

Three rules keep it safe:

- **Only open your own box.** Before the robot searches, a rule decides which boxes it may open. Another family's box stays shut, no matter what anyone asks.
- **Show your card.** Every answer says where it came from.
- **It's okay to say "I couldn't find it."** If no card helps, the robot says so, instead of guessing.

In a graph, the library trip is just one more stop (one node). The "check the card" rule is another stop after the answer. And if the first search finds nothing useful, a path can loop back: "ask the question a different way and try again", up to a limit of two tries, and then "I couldn't find it."

Want the grown-up version? [LEARN-RAG.md](LEARN-RAG.md) has it, and [rag-lab](rag-lab/README.md) lets you run it.

---

## Why grown-ups like it

- **Safer:** the robot can't spend money or send important things without permission.
- **Fewer mistakes:** a checker that doesn't guess catches errors before anyone sees them.
- **Never lost:** bookmarks mean crashes don't wipe out work.
- **Easy to see:** you can draw the map and point to exactly where the robot is.

## For curious grown-ups: what the code looks like

```ts
import { StateGraph, Annotation, START, END, interrupt, MemorySaver } from "@langchain/langgraph";

const Backpack = Annotation.Root({            // the state
  cups: Annotation<number>,
  price: Annotation<number>,
  approved: Annotation<boolean>,
});

const graph = new StateGraph(Backpack)
  .addNode("price", (s) => ({ price: s.cups * 1 }))           // a stop
  .addNode("askGrownUp", (s) => {
    const answer = interrupt({ question: `OK to spend $${s.price}?` }); // pause here
    return { approved: answer === "yes" };
  })
  .addNode("buyLemons", (s) => ({}))
  .addEdge(START, "price")                                       // a path
  .addConditionalEdges("price", (s) => (s.cups > 20 ? "askGrownUp" : "buyLemons")) // a fork
  .addConditionalEdges("askGrownUp", (s) => (s.approved ? "buyLemons" : END))
  .addEdge("buyLemons", END)
  .compile({ checkpointer: new MemorySaver() });                 // the bookmark
```

*(A simplified sketch. To run it, call `graph.invoke({ cups: 100 }, { configurable: { thread_id: "party-1" } })`. It pauses at the grown-up stop. Then resume it with `graph.invoke(new Command({ resume: "yes" }), { configurable: { thread_id: "party-1" } })`. Check the API names against the LangGraph version you install.)*

## Want to see it used for real?

Every case study in this folder uses LangGraph this way. Each one has its own kid version:

- [Kestrel Dubworks: The Movie Translators](kestrel-dubworks/KIDS.md)
- [Brackwater: Umbrellas for Breweries](brackwater-specialty/KIDS.md)
- [Tallowmere: The Fix-It Dispatchers](tallowmere-property/KIDS.md)
- [Fellwright & Quist: Fair Bills from Lawyers](fellwright-quist/KIDS.md)
- [Corvane: Keeping Medicine Cold](corvane-cold-chain/KIDS.md)
- [Thistlecombe: Paying the Builders Safely](thistlecombe-bank/KIDS.md)
