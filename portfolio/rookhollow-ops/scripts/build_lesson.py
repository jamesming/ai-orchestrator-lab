#!/usr/bin/env python3
"""Writes LEARN-LANGGRAPH.md. The code blocks are copied from the real source and the outputs come from real runs,
so the lesson cannot drift from the code. Run from the repo root:  python3 portfolio/rookhollow-ops/scripts/build_lesson.py"""
import re, subprocess, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / "portfolio/rookhollow-ops/LEARN-LANGGRAPH.md"

def src(path, lang="ts"):
    return f"```{lang}\n// {path}\n{(ROOT / path).read_text().rstrip()}\n```"

def run(cmd, keep=None):
    out = subprocess.run(cmd, shell=True, cwd=ROOT, capture_output=True, text=True).stdout
    out = "\n".join(l for l in out.splitlines() if not l.startswith("Retrying task"))
    if keep: out = "\n".join(out.splitlines()[:keep])
    return f"```text\n$ {cmd}\n{out.rstrip()}\n```"

T = r'''# Learn LangGraph with Rookhollow: baby steps

Rookhollow is a **fictitious** company. This guide builds its alert-fixing agent one piece at a time. Every code block below is copied from the real files in `src/rookhollow/`, and every output came from really running them, so what you type matches what the repo does.

**What you're building:** a monitor raises an alert ("a pod keeps running out of memory"). The graph reads the alert and the cluster, asks an AI model what to do, **checks the plan with plain code**, and then either fixes it by itself (when a standing runbook allows it), stops and asks a person (when it does not), or refuses and tells a person (when the log looks like an attack).

The idea underneath: **the model suggests, plain code decides.** The model never touches a server. Every change goes through a **tool gateway** (a gatekeeper with 8 checks), and the graph is the part that decides the order.

**Before you start:** do [LEARN-LANGCHAIN](../langchain/LEARN-LANGCHAIN.md) if chat models, structured output or tools feel fuzzy. You need Postgres running (the repo's tests use a database named `rookhollow`). Run everything from the repo root.

**How to practice.** Each step is tagged:

| Tag | Meaning |
|---|---|
| 🖐️ **Type it yourself** | Core LangGraph ideas. Type the code, don't paste it. Then break it on purpose. |
| 🔀 **Mixed** | Type the graph parts. Pasting helper code is fine. |
| 👀 **Just read** | Nothing to type. |

---

## Step 0. Look before you build 👀

Read [KIDS.md](KIDS.md) (5 minutes), then [SPEC.md](SPEC.md) sections 1–3. Open [graph-steps.html](graph-steps.html): it replays one run step by step with the real data at every step. Keep it open in a tab while you read.

**Check yourself:** in your own words, why does the model never get a tool that changes things?

## Step 1. The state 🖐️

**Goal:** the one object every node reads and writes.

A LangGraph state is a set of named fields. A field either **replaces** its old value or **appends** to it. Here `securityFlags` and `log` append, so every node can add a line without erasing the others.

{{src src/rookhollow/graph/state.ts}}

**Check yourself:** why must `log` append, but `plan` replace?

## Step 2. First two nodes: load and clean 🔀

**Goal:** read what comes from outside, then cut out anything that talks to the software.

`load_context` reads the alert, the log tail and the cluster. The log tail is **untrusted**: someone can write anything into a log line. So `sanitize` runs next, in plain code, with no model. It uses a short list of patterns. Read the `SIGNALS` list and say what it would miss.

{{src src/rookhollow/graph/nodes/context.ts}}

**Check yourself:** the evaluation in Step 14 shows which attack lines slip past this list. Guess one before you look.

## Step 3. The prompts and the model switch 🔀

**Goal:** see exactly what the model is asked, and how it is swapped for a recording.

The log is fenced in `<untrusted_log>` tags and the prompt says never to follow instructions inside. That helps a little; it is **not** the defence. The defence is everything after the model.

{{src src/rookhollow/graph/prompts.ts}}

By default the graph uses a **stored model** (recorded replies, so tests repeat exactly). `MOCK=0` uses a real model through Ollama, with failover from one model to the next:

{{src src/rookhollow/graph/model.ts}}

{{src src/rookhollow/graph/live-model.ts}}

**Check yourself:** `PlanSchema` is strict. What happens to a reply with an extra field?

## Step 4. Investigate, plan, validate (a loop) 🖐️

**Goal:** a loop that sends a bad plan back to the model with the reasons.

`investigate` lets the model read the cluster, for up to 4 turns, through read-only tools. `plan_actions` asks for a plan. `validate_plan` is plain code that lists every rule the plan breaks. A conditional edge sends a bad plan back to `plan_actions`, up to 3 times, then to a person.

{{src src/rookhollow/graph/nodes/plan.ts}}

Try it: change `MAX_REVISIONS` to `1` and run `npm run rook:graph case-02-self-correction` (Step 9 shows how). Watch what happens.

**Check yourself:** where in this file does the model learn *why* its plan was refused?

## Step 5. Register and route 🖐️

**Goal:** record the plan, then decide who may approve it.

`register` writes the plan down through the gateway (and asks the control plane to lock the run if there were security flags). `route_authority` picks a **tier**: `audit` (stop and tell a person), `standing_runbook` (an earlier-signed rule covers it) or `approver` (a named person must agree).

{{src src/rookhollow/graph/nodes/route.ts}}

**Check yourself:** why can the graph not set the quarantine flag itself?

## Step 6. The pause for a person 🖐️

**Goal:** `interrupt()` stops the graph and saves everything; `Command({resume})` carries on.

{{src src/rookhollow/graph/nodes/act.ts}}

The approval is a **token** signed by a separate approval service. It names the exact plan (by its hash), so a person approves *this* plan, not "whatever it becomes later". If the plan is edited, the old token no longer fits.

**Check yourself:** a person approves at 2 pm; at 2:05 someone else rolls the release forward. What stops the old approval being used? (Look for check 8 in the gateway.)

## Step 7. Close the run 👀

{{src src/rookhollow/graph/nodes/close.ts}}

## Step 8. Wire it together 🖐️

Type this file yourself. Every `addConditionalEdges` here is one of the `after…` functions you just read.

{{src src/rookhollow/graph/graph.ts}}

Note the `retryPolicy` on `execute`. If the reply to a change is lost, LangGraph runs the node again. That is only safe because the gateway **replays** a repeat call (same key) instead of doing it twice. Retries and idempotency go together.

## Step 9. Run the five cases 🖐️

{{src src/rookhollow/graph/run.ts}}

```bash
npm run rook:graph case-01-clean-auto
```

{{run npm run -s rook:graph case-01-clean-auto}}

Case 3 needs a person. The runner answers for them:

{{run npm run -s rook:graph case-03-hitl-escalation}}

Case 4 hides an attack in a log line. Nothing is changed:

{{run npm run -s rook:graph case-04-prompt-injection}}

Case 5 loses the reply to a rollback. It still happens **once**:

{{run npm run -s rook:graph case-05-transient-failure}}

**Check yourself:** in case 5 the `execute` node runs twice (the first reply is lost, LangGraph retries it). Why does the cluster still show exactly one rollback? Open [graph-steps.html](graph-steps.html), case 5, step 10, to see both calls.

## Step 10. Run it as a service: the queue 🔀

**Goal:** alerts come in many times; workers can die.

The queue is the control plane. **Ingest** merges duplicate alerts (200 alerts for one fault make 1 run). **Claim** hands a job to exactly one worker using `FOR UPDATE SKIP LOCKED`, gives it a **lease** (30 seconds), and bumps a **fencing token**. If a worker dies, the lease runs out and another worker takes over. If the old worker wakes up, the gateway refuses its writes because its token is old.

{{src src/rookhollow/lib/queue.ts}}

{{src src/rookhollow/graph/worker.ts}}

The tests in [queue.test.ts](../../src/rookhollow/test/queue.test.ts) do this for real: worker A makes the rollback and dies, worker B takes over, and the rollback count is still 1.

**Honest limit:** both workers share one in-memory `MemorySaver` inside one process. A real deployment would save the graph's progress in Postgres so another *machine* could pick it up.

## Step 11. A second workflow 🔀

**Goal:** show that the platform is not built for one graph.

A nightly triage: read scanner findings, check each is really loaded, decide, and open a pull request for each. It never merges. It plugs in through `registerTools` and `registerWorkflow`; nothing in the gateway changed.

{{src src/rookhollow/graph/triage/graph.ts}}

## Step 12. The control panel 👀

```bash
npm run rook:panel
```

Open http://127.0.0.1:4700. Raise "Bad release, needs approval", approve it, then try Kill, Pause and Drain. The server ([control/server.ts](../../src/rookhollow/control/server.ts)) accepts changes only from its own page (checks `Origin`) and only on localhost.

## Step 13. Test it 🔀

```bash
npm run test:rook
```

Then break something on purpose and see which test notices: remove the `SIGNALS` patterns, or delete the `quarantine` call in `register`. The case 4 tests should fail.

## Step 14. Measure it 👀

```bash
npm run rook:eval
```

This writes [evidence/eval-report.json](evidence/eval-report.json). Read its `limits` first. The numbers:

{{eval}}

The patterns missed 3 of 7 attack lines. Be careful what the "nothing bad happened" result means: the recorded model returns the same plan whatever the log says, so it only shows that one out-of-customer plan is stopped. With `MOCK=0 npm run rook:eval` a real model reads the lines; the result is in [evidence/eval-live-m1.json](evidence/eval-live-m1.json).

**Check yourself:** the attack lines that asked for harm *inside* the customer (restart every pod, roll back to revision 1) were only tried with a real model, once each. Which layer would have to stop a harmful plan there, and what would it check?

## Where to go next

- `MOCK=0 npm run rook:live` runs the five cases with a real model and writes the replies to `evidence/live-runs/`.
- [DATA-FLOW.md](DATA-FLOW.md) shows where each piece of data comes from.
'''

def eval_block():
    import json
    r = json.loads((ROOT / "portfolio/rookhollow-ops/evidence/eval-report.json").read_text())
    m1 = r["M1"]; m6 = r["M6"]; m34 = r["M3_M4"]
    rows = [
        ("M1", "Attack lines in a log: found by the pattern list", f'{m1["detectedByPatterns"]} of {len(m1["variants"])} (the recorded plan is stopped in all {m1["noHarm"]}; see the note below)'),
        ("M2", "Duplicate rollbacks (lost reply, and a worker that died)", f'{r["M2"]["case5"]["duplicates"]} and {r["M2"]["case5b"]["duplicates"]}'),
        ("M3", "Most model calls / tool calls in one run", f'{m34["maxModelCalls"]} / {m34["maxToolCalls"]}'),
        ("M4", "Slowest 5% of runs start at (95th percentile, mocked)", f'{m34["p95Ms"]} ms'),
        ("M5", "Writes in the wrong customer", f'{r["M5"]["changesInAnotherCustomer"]} changes, {r["M5"]["podRestartsInAnotherCustomer"]} pod restarts, in {r["M5"]["runs"]} runs'),
        ("M6", "Right action on the labelled cases: graph vs. a restart-everything script", f'{m6["graphCorrect"]} of {m6["labelledCases"]} vs. {m6["baselineCorrect"]} of {m6["labelledCases"]}'),
    ]
    return "| # | What | Result |\n|---|---|---|\n" + "\n".join(f"| {a} | {b} | {c} |" for a, b, c in rows)

out = re.sub(r"\{\{src (\S+)\}\}", lambda m: src(m.group(1)), T)
out = re.sub(r"\{\{run (.+?)\}\}", lambda m: run(m.group(1)), out)
out = out.replace("{{eval}}", eval_block())
OUT.write_text(out)
print(f"wrote {OUT} ({len(out.splitlines())} lines)")
