# Rookhollow: where the data goes

One request from the helper, from left to right.

```mermaid
flowchart LR
  H[helper or test] -- "session + tool + arguments + permission" --> M[MCP server]
  M --> G{gateway: 8 checks}
  G -- "any check says no" --> X[refused: nothing changes]
  G -- "all pass" --> S[(pretend servers)]
  S --> A[(audit record)]
  X --> A
  A --> P[evidence PDFs]
```

MCP means Model Context Protocol, a standard way for a model to call tools.

| Data | Who writes it | Who reads it | Trusted? |
|---|---|---|---|
| [seed.json](fixtures/seed.json): customers, servers, runbooks, approvers | `generate_fixtures.py` | database setup, PDF builder | Yes |
| [fixtures/untrusted/](fixtures/untrusted/): alerts and logs | `generate_fixtures.py` (standing in for real monitoring) | the graph (`load_context`, then `sanitize`) | **No** |
| Session (which customer, which step, which worker) | the control plane: the queue claims the job and sets the fencing token | gateway | Yes, because it is signed |
| Approval token | the approval service (the control panel and the tests stand in for it) | gateway | Yes, because it is signed |
| Pretend servers (Postgres tables) | gateway only | gateway | Yes |
| Audit record | gateway only, add-only | tests, evidence PDFs | Yes, and edits can be detected |
| Job queue and leases (`runs`, `controls`) | the control plane (admin connection) | workers, the control panel | Yes |
| Scanner findings and loaded packages (second workflow) | `generate_fixtures.py` (standing in for a scanner) | the triage graph | **No**: a finding is a claim until the graph checks the package is loaded |
