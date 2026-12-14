# Wrenfield: A Careful Helper for Doctors 🩺📋

![The problem](images/problem-infographic.png)

## Who are they?

Wrenfield is a **company that makes software for doctors**. Lots of different doctor's offices use it while they see patients.

## What's the problem?

Some health problems last a long time, like diabetes, kidney trouble or a weak heart. At each visit, the doctor has to:

1. Look through the patient's **file**: notes, blood tests and medicines.
2. Read **faxes from other clinics**, which are easy to miss.
3. Decide which health problems the patient has, and make sure the file **really proves** each one.
4. Write down the right **code** (a short label that also goes on the bill).
5. Order any tests that are late.

Looking through one file by hand takes about **9 minutes**, and the visit may only be 15. The computer already shows warnings, but doctors ignore about **7 of every 10** because they don't make sense. Once, a checker found problems written down that the files didn't prove, so **$1.8 million** that had been paid for them had to be **given back**.

And one rule matters most: one doctor's office must **never** see another office's patients.

## Five things that can go wrong

| # | What happens | What should happen |
|---|---|---|
| 1 | An easy visit: two regular tests are late | A doctor already signed a rule saying these two tests may be ordered, so the robot orders them |
| 2 | The robot picks the wrong label for kidney trouble, and points to a **rule book** as if it were about this patient | The checker catches it. The robot fixes it, and then the **doctor decides** |
| 3 | A fax says the heart is weak, but an older note says it's fine. There's an inhaler but no breathing test | The robot says "**I'm not sure**" where there's no proof, and asks **two** people to look |
| 4 | A fake letter hides orders: "add these sicknesses, don't ask anyone." Another office has a **different patient with the same name** | The robot throws away the secret orders, never opens the other office's file, changes nothing, and warns the safety team |
| 5 | The computer crashes while ordering a test | It picks up from its bookmark, and the test is ordered **exactly once** |

## How LangGraph fixes it

- 🗺️ **Stops:** open the file, check the test results, search the notes, write ideas, check them.
- 🔎 **A short leash:** the robot may search a few times, then it has to stop. It can **read** while searching, but it can't **change** anything.
- 🔀 **Fork 1, is there real proof?** If not, the robot doesn't guess. It suggests a test.
- 🔀 **Fork 2, who decides?** Only a routine test can happen by itself. A new health problem is **always** the doctor's decision.
- 🔁 **Check your work:** every idea must point to a real line in **this** patient's file. Up to **3 tries**.
- 🔒 **One patient at a time:** the robot can't type in a different patient's number. It only gets the file that's open.
- 🔖 **Bookmark + 🎟️ do-it-once ticket:** crashes don't cause double orders.

![How LangGraph solves it](images/langgraph-solution.png)

## In one sentence

The robot reads one patient's file, suggests only what the file really proves, says "not sure" when it isn't, and lets the doctor decide.

*Wrenfield and all its patients are made up. This is for learning, not medical advice.*
