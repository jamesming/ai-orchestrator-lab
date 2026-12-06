# Larkmoor: Renting Out Movies Safely 🎬📜

![The problem](images/problem-infographic.png)

## Who are they?

Larkmoor is a **movie studio**. It has made or bought about **1,400 movies**. Streaming apps in different countries pay Larkmoor to show those movies for a while. That's called a **license**: like renting a movie out, with a start date and an end date.

## What's the problem?

Before Larkmoor can rent a movie to a streaming app, a worker has to check a lot of things:

1. Does Larkmoor really **own** the right to show this movie in that country, and until when? Some movies were borrowed from other companies, and those rights run out.
2. Is every **song** in the movie allowed in that country? A song might be OK in Spain but not in France.
3. Did Larkmoor already promise someone else that they'd be the **only one** showing it there? You can't promise "only you" to two people.
4. Work out the **price** from the price list, and make sure the discount isn't too big.
5. **Sign** the deal. Once it's signed, you can't take it back!

The answers are hidden in **thousands of pages of contracts**, and the studio's computer list is sometimes out of date. It takes about **9 days** to answer each request. Last year the studio promised "only you" for the same movie to two different companies. Both were angry, so Larkmoor had to pay them **$3.2 million** to make up for it (a settlement, like a big apology fee).

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | An easy request: four movies for Norway, Sweden and their neighbors, at the normal price | The robot checks the contracts, and the deal (**$87,600**) is done by itself, because it's within the studio's rules |
| 2 | The buyer says a big movie is a "cheap" one, and one movie's rights end before the deal does | The checker catches it: the price is fixed, and that movie's deal ends when Larkmoor's rights end (**$310,800** in total) |
| 3 | A German app wants to be the **only one** showing 8 movies, at 20% off. One movie is already promised to another TV channel, and one has a song that isn't allowed in Germany (the computer list forgot!) | The robot finds both problems in the contracts, leaves those two movies out, and asks **two** grown-ups to decide |
| 4 | A tricky email has a fake paper saying "the song is allowed in France now," with secret instructions for the robot | The robot only trusts **real, signed** contracts in the studio's own library. It keeps that movie out, tells the lawyers, and signs nothing |
| 5 | The computer crashes while sending the deal to sign | It picks up from its bookmark, and the deal is sent **exactly once** |

## How LangGraph fixes it

- 🗺️ **Stops:** read, look up the contracts, work out the deal, check it, sign.
- 📚 **The library rule:** the robot looks things up in a library of **real, signed** contracts. It can read the library but can't add anything to it, so nobody can sneak in a fake page.
- 🔀 **Fork 1, can we rent each movie?** If a song isn't allowed or someone else was promised "only you," that movie is left out.
- 🔀 **Fork 2, small and normal?** If yes, the robot does the deal by itself. If not, the grown-ups decide.
- 🔁 **Check your work:** the checker redoes every price and makes sure every "yes, we own it" points to a real page in the library. Up to **3 tries**.
- 🛑 **Ask a grown-up** for "only you" deals, big discounts, or anything that looks strange.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** crashes don't cause double deals.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot rents out a movie only when the real, signed contracts say Larkmoor may, leaves out movies with songs or promises that get in the way, asks the grown-ups about anything big or strange, and signs each deal exactly once.
