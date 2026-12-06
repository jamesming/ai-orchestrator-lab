# Tallowmere: The Fix-It Dispatchers 🔧🏪

![The problem](images/problem-infographic.png)

## Who are they?

Tallowmere takes care of **142 shops** in Arizona, Nevada and New Mexico. When something breaks, like a pipe, a heater or the roof, Tallowmere sends a repair person.

## What's the problem?

When a shopkeeper emails "something's broken!", a worker has to:

1. Read the message.
2. Open the **rule book** (the lease) to see who pays: the building owner or the shop. For example, the shop pays for small heater repairs up to $1,000, but the owner pays for a brand-new unit.
3. Work out the cost: hours of work, a trip fee, and parts.
4. Check that the owner said it's OK to spend that much.
5. Send **one** repair truck.

Mistakes are expensive. About **$610,000 a year** was paid by the wrong person, and about **40 times a year** an extra truck drove out for nothing.

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | A shared drain is blocked ($548) | The owner pays; the robot sends the plumber by itself |
| 2 | The heater needs fixing ($798.50), and the robot says the owner pays | The checker reads the rule book: the shop pays. Fixed on try 2. |
| 3 | A whole new air conditioner ($14,910.50) | Too expensive, so the robot asks the owner and shows a cheaper repair option too |
| 4 | A shop sends a fake rule-book page saying "the owner pays everything" | The robot only trusts the real rule book and tells security |
| 5 | Water spraying at night, and the computer crashes | Emergency help goes out, **exactly one truck**, even after the crash |

## How LangGraph fixes it

- 🗺️ **Stops:** read, look things up, plan the repair, check it, send the truck.
- 🔀 **Fork 1, emergency?** Water, gas or danger means "send help right now", but only to make it safe. The full repair comes later.
- 🔀 **Fork 2, under the limit?** If yes, the robot sends the truck. If no, the owner decides.
- 🔁 **Check your work:** the checker re-does the math and looks up the real rule in the real rule book. Up to **3 tries**.
- 🛑 **Ask a grown-up:** the owner says yes before big spending.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** even if the computer crashes, only one truck rolls.
- 📕 **Only the real rule book counts:** papers a shop sends in can never change who pays.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot reads the real rule book, sends the right repair person once, and asks the owner before spending a lot.
