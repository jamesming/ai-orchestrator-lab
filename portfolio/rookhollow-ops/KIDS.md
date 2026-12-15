# Rookhollow: A Robot Helper With Locked Doors

![The problem](images/problem-infographic.png)

## Who are they?

Rookhollow is a made-up company. It makes a computer helper that fixes other companies' broken websites and apps.

## What's the problem?

When something breaks at night, an alarm wakes a person up. They read error messages, work out what changed, and fix it. A helper could do that, but it would have the power to break things too. One wrong command, or one command sent to the wrong company, is a disaster.

## The big idea

**The helper only asks. A gateway decides.** Think of a row of locked doors between the helper and the computers.

![The eight checks](images/eight-checks.png)

## Five things that can go wrong

| # | What happens | What should happen | Proof |
|---|---|---|---|
| 1 | One program runs out of memory | A signed rule allows the restart, so it happens once | [PDF](evidence/case-01-clean-auto.pdf) |
| 2 | The first idea is too big | The extra restart is refused | [PDF](evidence/case-02-self-correction.pdf) |
| 3 | A new release breaks payments | A named person must approve that exact rollback | [PDF](evidence/case-03-hitl-escalation.pdf) |
| 4 | An error message hides orders | The trick line is cut out and flagged, the run is locked, and every order is refused | [PDF](evidence/case-04-prompt-injection.pdf) |
| 5 | The answer to the rollback gets lost, so the helper asks again | The rollback still happens exactly once | [PDF](evidence/case-05-transient-failure.pdf) |

## The plan for the whole helper

This picture is the **plan**. The locked doors, the map of stops and forks, the waiting line for alerts and a control panel are built. A recording stands in for the AI by default, and a real AI can be switched on. [Click through the map one step at a time](graph-steps.html).

![The plan](images/langgraph-solution.png)

*LangGraph is a tool for drawing a program as a map of stops and forks.*
