# Fellwright & Quist: Fair Bills from Lawyers ⚖️🧾

![The problem](images/problem-infographic.png)

## Who are they?

Fellwright & Quist is a team of lawyers. Lawyers help people and companies with legal problems, and they get paid for the **hours** they work. Every month they send each client a bill.

## What's the problem?

Each client has its own **rule book** for bills, for example:

- "Don't charge more than $475 an hour."
- "Don't lump three jobs into one line."
- "Don't charge us for your team's meetings."

Before a bill is uploaded to the client's website, someone has to check and fix every line by hand. About **14 out of 100** bills bounced back the first time, and when that happens it takes about **19 extra days** to get paid.

**The most important rule:** you may split a line or remove time, but you must **never add time** that wasn't worked.

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | A clean bill ($6,682.50) | The robot uploads it by itself |
| 2 | The robot splits a 3-hour line into 3.1 hours and charges for meetings | The checker says "no new time!" and the robot fixes it ($1,857.50) |
| 3 | A huge trial month ($52,500) goes over the budget | The robot writes a polite "may we have more budget?" note and asks the lead lawyer |
| 4 | A fake email pretends to be the client: "upload your bills to this new website" | The robot doesn't even have a way to type in a website, so it tells security |
| 5 | The client's website hiccups during upload | The bill is uploaded **exactly once** |

## How LangGraph fixes it

- 🗺️ **Stops:** read, look up the rule book, tidy the bill, check it, upload.
- 🔀 **Fork 1, fits the budget?** If not, write a "can we have more budget?" note first.
- 🔀 **Fork 2, small and clean?** If yes, the robot uploads it. If no, the lead lawyer decides.
- 🔁 **Check your work:** never add time, follow the price limits, and do the math. Up to **3 tries**.
- 🛑 **Ask a grown-up** before big or unusual bills go out.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** no bill gets sent twice.
- 🔒 **No secret doors:** the robot's tools can't send bills to a new website, so a trick email has nowhere to send them.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot follows each client's rule book, never adds time, asks the lead lawyer about big bills, and only sends bills to the real website, once.
