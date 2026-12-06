# Thistlecombe: Paying the Builders Safely 🏦🏗️

![The problem](images/problem-infographic.png)

## Who are they?

Thistlecombe is a **bank**. When people want to build apartments or townhouses, the bank lends them the money.

But the bank doesn't hand over all the money at once. A building goes up one piece at a time: first the ground, then the floor, then the walls, then the roof. So the bank pays **one piece at a time** too.

## What's the problem?

Every month the builder sends a bill: "We finished this much, please pay us." Before paying, a bank worker has to:

1. Check the bill against the **inspector**, a person who visits the building and writes down how much is really finished.
2. Make sure every helper (the plumber, the roofer, the electrician) **got paid last time**. Each one signs a receipt. If a helper isn't paid, they can put a claim on the building.
3. Keep back **10 cents of every dollar** until the building is done, just in case.
4. Make sure there's still enough loan money left to **finish** the building.
5. Send the money to the builder's **real** bank account. Sent money can't be taken back!

The bank checks about **1,900** bills a year. Builders wait about **4.5 days** to get paid, and last year the bank sent builders **$1.4 million** too early, before the work was really done. That money was at risk, because if a builder quits halfway, the bank might not get it back.

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | A clean bill: everything matches the inspector, and all the receipts are there | The robot sends **$172,530** by itself, because it's within the bank's rules |
| 2 | The builder says the walls are **60%** done, but the inspector saw **40%** | The checker catches it. The robot pays only for the 40% (**$83,610** in total) |
| 3 | The builder hit giant rocks, so the job costs **$84,000** more than planned. One helper wasn't paid and made a claim on the building | The robot holds back that helper's part, works out that the owners must add **$24,000** of their own money, and asks **two** loan officers |
| 4 | A fake email says "we changed banks, send the money to this new account" | The robot has **no way** to type in a new account. It keeps the money, tells the fraud team, and says "call the builder at the phone number we already have" |
| 5 | The computer crashes while sending the money | It picks up from its bookmark, and the money is sent **exactly once** |

## How LangGraph fixes it

- 🗺️ **Stops:** read, look things up, work out the payment, check it, pay.
- 🔀 **Fork 1, is all the paperwork there?** If a helper wasn't paid, that part of the bill waits.
- 🔀 **Fork 2, small and normal?** If yes, the robot pays by itself. If not, the loan officers decide.
- 🔁 **Check your work:** the checker redoes every number using the inspector's visit, with no guessing. Up to **3 tries**.
- 🛑 **Ask a grown-up** before big payments, changes to the plan, or anything that looks strange.
- 🚫 **A rule nobody can break:** money only goes to the builder's **real** account that the bank already checked by phone. Not even a loan officer can make the robot send it somewhere new.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** crashes don't cause double payments.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot pays only for work the inspector really saw, holds back the parts where helpers weren't paid, asks the loan officers when something big changes, and sends money only to the builder's real account, exactly once.
