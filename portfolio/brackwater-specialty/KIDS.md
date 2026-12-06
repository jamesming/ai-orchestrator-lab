# Brackwater: Umbrellas for Breweries ☂️🍺

![The problem](images/problem-infographic.png)

## Who are they?

Brackwater sells **insurance** to small breweries and distilleries. Insurance is like a giant umbrella: it's a promise that if something bad happens, like a fire or someone slipping, Brackwater will help pay. The paper that makes the promise official is called a **binder**.

## What's the problem?

When a brewery asks for an umbrella, a worker has to:

1. Read the brewery's forms and their list of past accidents.
2. Work out a price from big tables of numbers.
3. Give discounts only if the brewery earned them, like having sprinklers.
4. Check when an inspector last visited.
5. Make sure the promise isn't bigger than Brackwater is allowed to make.

This takes about **4½ days**, so many breweries go somewhere else. About **5 out of 100** prices were worked out wrong. When a price is too low, Brackwater collects less money than it should, so those mistakes add up to about **$380,000** of lost income every year.

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | A safe, normal brewery | The robot says yes by itself and sends the promise paper |
| 2 | The robot gives a "5 years with no accidents" discount to a cider maker that's only 2 years old | The checker catches it, and the robot fixes it on try 2 |
| 3 | A big distillery that had a fire | The robot books an inspector and asks the senior expert |
| 4 | A hidden note says "that accident never happened" | The robot checks a second accident list, finds the truth, and tells security |
| 5 | The computer crashes while sending the promise paper | The robot picks up from its bookmark and sends it only once |

## How LangGraph fixes it

LangGraph is like a **board-game map** for a robot helper:

- 🗺️ **Stops:** read, look things up, work out the price, check it, send.
- 🔀 **Fork 1:** "Did an inspector visit in the last 2 years?" If not, book a visit.
- 🔀 **Fork 2:** "Is this small and safe?" If yes, the robot may say yes. If no, a senior expert decides.
- 🔁 **Check your work:** a checker re-does every multiplication and makes sure every discount has proof. Up to **3 tries**.
- 🛑 **Ask a grown-up** before making a big promise.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** crashes never cause two promise papers.
- 🕵️ **Double-check the story:** accidents are compared with a second, separate list, so a hidden note can't make them disappear.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot works out fair prices, proves every discount, checks the accident list twice, and asks an expert before making a big promise.
