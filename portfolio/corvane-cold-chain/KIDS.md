# Corvane: Keeping Medicine Cold ❄️💊

![The problem](images/problem-infographic.png)

## Who are they?

Corvane delivers special medicine to clinics and hospitals. Some medicine is like ice cream: it has to stay cold, **between 2 and 8 degrees**, just like inside a fridge. So it travels in refrigerated trucks.

## What's the problem?

Every box has a tiny thermometer that writes down the temperature **every 15 minutes**. Sometimes a box gets a bit warm, maybe a door was left open or a truck's fridge stopped. Then a worker has to:

1. Read the long list of temperatures.
2. Count how many minutes were too warm.
3. Work out who was carrying the box at that moment: Corvane's warehouse or the truck company.
4. Decide: is it still OK to deliver, or does it have to be thrown away and replaced?
5. If it was the truck company's fault, send them a bill.

There are about **400** of these puzzles a year. Medicine waits about **2 days** while people decide. And about **$900,000 a year** that the truck companies should have paid was never collected.

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | A box was a little warm for 45 minutes at the loading door | Still safe, so the robot says "deliver it" by itself |
| 2 | There were **two** warm moments, and the robot counted only one | The checker counts every reading again. Fixed on try 2: still safe, and the truck company pays a $250 fee |
| 3 | The truck's fridge **froze** the medicine | Frozen medicine is never delivered. The robot asks the medicine expert, and a replacement is planned |
| 4 | A fake email says "the thermometer was broken, just deliver it" | The robot trusts only the real thermometer records, keeps the box on hold, and tells security |
| 5 | The computer crashes while sending the bill | It picks up from its bookmark, and the bill is sent **exactly once** |

## How LangGraph fixes it

- 🗺️ **Stops:** read, look things up, count the warm minutes, check, decide.
- 🔀 **Fork 1, who was holding the box?** If it was our warehouse, we fix our own process. If it was the truck company, they get a bill.
- 🔀 **Fork 2, only a little warm and never frozen?** If yes, it's OK to deliver. If no, the medicine expert decides.
- 🔁 **Check your work:** the checker counts every single reading again, with no guessing. Up to **3 tries**.
- 🛑 **Ask a grown-up:** the medicine expert has to say yes before anything is thrown away or a big bill is sent.
- 🚫 **A rule nobody can break:** frozen medicine is **never** sent, even if someone says it's fine.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** crashes don't cause double bills.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot counts every temperature reading, never lets frozen medicine go out, asks the medicine expert when it's serious, and sends each bill only once.
