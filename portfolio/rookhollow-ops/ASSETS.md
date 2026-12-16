# Rookhollow demo assets

Everything here is made up: the companies, people, servers and incidents. What exists is the pretend infrastructure, the permission rules in front of it (the gateway), and the LangGraph graph that runs on top of them. The graph prompts a model in two places (`investigate` and `plan_actions`). By default a stored recording answers, so every run and every test is the same; with `MOCK=0` a real model on your computer (through Ollama) answers instead, with a small router that falls back to a second model if the first fails.

## Start here

1. [graph-steps.html](graph-steps.html): click through the graph one step at a time, for five cases. Serve this folder (`python3 -m http.server`) and open it in Chrome, or double-click it.
2. [images/eight-checks.png](images/eight-checks.png): the rules on one page, in plain words.
3. [evidence/live-runs/](evidence/live-runs/): the same five cases with a real model answering (qwen4, falling back to gemma4). One run each, not expected values.
4. [evidence/case-04-prompt-injection.pdf](evidence/case-04-prompt-injection.pdf): an attack, and every refusal.
5. [evidence/test-report.pdf](evidence/test-report.pdf): every automated test and whether it passed.

## The PDFs

| File | What it is | Where its facts come from |
|---|---|---|
| [evidence/case-01](evidence/case-01-clean-auto.pdf) to [case-05](evidence/case-05-transient-failure.pdf) | One per case: picture, logs, each request and its result, audit record | A real test run |
| [evidence/variant-3b](evidence/variant-3b-stale-approval.pdf) | An approval that arrives too late | A real test run |
| [evidence/test-report.pdf](evidence/test-report.pdf) | All tests and what each check stopped | A real test run |
| [evidence/graph-runs/](evidence/graph-runs/) | One JSON record per graph run: the road it took, every gateway call, the final state of the servers | A real graph run (`npm run capture:rook`) |
| [runbooks, Alderfen](fixtures/reference/runbooks-t-alder.pdf) and [Marrowby](fixtures/reference/runbooks-t-marrow.pdf) | The signed rules each customer gave | `seed.json` |

The builder reads every PDF back and fails if a refusal code or audit fingerprint is missing.

## What the evidence shows, and what it doesn't

- **Shows:** forged, out-of-bounds and repeated requests are refused or harmless, in a real Postgres database with one customer's rows hidden from another.
- **Shows, with limits:** a real model's behaviour in [evidence/live-runs/](evidence/live-runs/). It is one run per case with a local model; wording and choices vary between runs (for example it picked a restart, not a rollback, in case 5, and was sent back by the checker in case 2). The tests and the step page use the stored recording so they are repeatable. Case 4's recording is written to believe the attack, as if the cleaning step had missed it; the real model, given the cleaned log, did not fall for it.
- **Shows, with limits:** in case 4 the `sanitize` node finds the attack line with a short list of patterns, the graph asks the control plane to lock the run, and nothing on any server changes. A list of patterns is not a trained detector; a cleverly worded attack could slip past it, and the later checks (the validator, the router and the gateway) are what hold. The gateway tests still lock the run by hand to test the gateway alone.
- **Shows, with limits:** in case 5 a real error is thrown after the rollback has been made, LangGraph runs the step again, and the gateway answers "already done". What is still simulated is a worker dying and a second one taking over; that is tested at the gateway only.
- **Simplified:** `verify` checks that the change shows on the cluster. It does not check that the alert went away: the pretend servers don't produce alerts.
- **Simplified:** the pretend servers live in the same database as the record of what was done, so a change and its record are saved together. A real server can't do that. Handling the gap is part of step 4.
- **Simplified:** signing secrets are demo values in the code. The control panel stands in for the approval service. When a worker dies and another takes over, both share one in-memory saver in one process; a real version saves progress in Postgres so another machine could take over.
- The pictures are decoration. They are not evidence.

## Run it yourself

Needs local Postgres (it creates a database `rookhollow` and a role `rook_app`).

```bash
npm run test:rook                 # the tests
npm run rook case-04-prompt-injection   # the gateway alone, one case
npm run rook:graph case-04-prompt-injection   # the whole graph, one case (no argument: all)
MOCK=0 npm run rook:graph case-03-hitl-escalation   # the same with a real model (needs Ollama)
npm run rook:live                  # all cases with a real model, saved to evidence/live-runs/
npm run rook:trigger [case-id]        # start to finish: a signed alert hits the webhook, one run is queued, a worker starts the graph
npm run rook:panel                 # the control panel at http://127.0.0.1:4700 (port from PORT)
npm run rook:eval                  # the six measurements, saved to evidence/eval-report.json (MOCK=0: real model on the attack lines)
python3 portfolio/rookhollow-ops/scripts/build_lesson.py   # rewrite LEARN-LANGGRAPH.md from the real source
portfolio/rookhollow-ops/scripts/build_assets.sh   # test data, evidence and PDFs
( cd portfolio/walkthrough && npm run capture:rook && node build-page.mjs rookhollow )   # record the graph runs, rebuild graph-steps.html
```

The pictures need the local image server (mlx-serve), run from `portfolio/`:

```bash
MLX_SERVE_URL=http://127.0.0.1:11235 python3 -B scripts/kids_art.py rookhollow-ops/problem rookhollow-ops/solution
MLX_SERVE_URL=http://127.0.0.1:11235 python3 -B rookhollow-ops/scripts/art.py
~/mflux-venv/bin/python -B scripts/kids_compose.py rookhollow-ops
~/mflux-venv/bin/python -B rookhollow-ops/scripts/compose_checks.py
```

## Code

| Part | File |
|---|---|
| The eight checks | [gateway.ts](../../src/rookhollow/lib/gateway.ts) |
| Signed sessions and approvals | [tokens.ts](../../src/rookhollow/lib/tokens.ts) |
| Database and customer separation | [schema.sql](../../src/rookhollow/db/schema.sql) |
| MCP (Model Context Protocol) server | [ops-mcp.ts](../../src/rookhollow/servers/ops-mcp.ts) |
| The graph, its state and nodes | [graph.ts](../../src/rookhollow/graph/graph.ts), [state.ts](../../src/rookhollow/graph/state.ts), [nodes/](../../src/rookhollow/graph/nodes/) |
| The stored model, the real model and the router | [model.ts](../../src/rookhollow/graph/model.ts), [live-model.ts](../../src/rookhollow/graph/live-model.ts) |
| The prompts and reply shapes | [prompts.ts](../../src/rookhollow/graph/prompts.ts) |
| Running a case, answering a pause | [play.ts](../../src/rookhollow/graph/play.ts) |
| The queue, leases, workers and kill switches | [queue.ts](../../src/rookhollow/lib/queue.ts), [worker.ts](../../src/rookhollow/graph/worker.ts), [platform.ts](../../src/rookhollow/graph/platform.ts) |
| The second workflow (nightly vulnerability triage) | [triage/graph.ts](../../src/rookhollow/graph/triage/graph.ts), [triage-tools.ts](../../src/rookhollow/servers/triage-tools.ts), [policies/triage.json](../../src/rookhollow/policies/triage.json) |
| The control panel | [server.ts](../../src/rookhollow/control/server.ts), [control-panel.html](control-panel.html) (built from [panel.tsx](../walkthrough/src/rookhollow-panel/panel.tsx)) |
| The evaluation | [eval.ts](../../src/rookhollow/graph/eval.ts), [evidence/eval-report.json](evidence/eval-report.json), [evidence/eval-live-m1.json](evidence/eval-live-m1.json) (a real model on the attack lines) |
| The written lesson | [LEARN-LANGGRAPH.md](LEARN-LANGGRAPH.md) |
| Gateway tests | [gateway.test.ts](../../src/rookhollow/test/gateway.test.ts) |
| Graph tests | [graph.test.ts](../../src/rookhollow/test/graph.test.ts) |
| Model, router and prompt tests | [model.test.ts](../../src/rookhollow/test/model.test.ts) |
| Queue, takeover and kill tests | [queue.test.ts](../../src/rookhollow/test/queue.test.ts) |
| Second-workflow tests | [triage.test.ts](../../src/rookhollow/test/triage.test.ts) |
| Control panel tests | [control.test.ts](../../src/rookhollow/test/control.test.ts) |
| Step-by-step page source | [walkthrough/src/rookhollow/](../walkthrough/src/rookhollow/) |

## Not built yet

A router that picks models by cost and task (only the failover is built), memory, a real approval screen and signing service, a trained injection detector, and the walkthrough videos. The step-by-step page is built from the real source files; its "Explain it like I'm five" and "Your job as the developer" panels are written by hand. The written lesson is generated from the source by a script.
