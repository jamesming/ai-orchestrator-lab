# Shared Architecture Patterns

All case studies in this folder use the same safety and durability mechanics. Each `SPEC.md` names the domain-specific tools, rules and numbers. This file defines the parts that don't change. Kestrel Dubworks (`kestrel-dubworks/SPEC.md`) is the fully worked reference.

## 1. Write classes (enforced in the MCP server, not the prompt)

| Class | Meaning | Server requires |
|---|---|---|
| **R** | Read-only observation | nothing |
| **W1** | Reversible or internal (tentative holds, internal notices, state records) | `idempotencyKey` |
| **W2** | Commitment inside a **human-signed standing delegation** (authority grant, NTE, billing policy) | `idempotencyKey` + `authorization: { kind: "delegation", policyId }`. **The server re-checks the policy against its own records.** |
| **W3** | Irreversible or financial commitment outside delegation | `idempotencyKey` + `authorization: { kind: "approval", token }` |

- LLM nodes are bound to **R tools only**. Write tools are called by deterministic nodes. Binding a W tool to a model is a startup error.
- The auto lane may call W1 and W2 only. That's how a case can "run autonomously" while still meeting "human approval before any irreversible commitment": the human approved the delegation in advance, and the server enforces its limits.

## 2. Approval token

- After `interrupt(packet)`, an authenticated approval service (never the graph or the LLM) mints `token = HMAC_SHA256(secret, threadId | recordId | packetHash | exp)`.
- It resumes the graph with `new Command({ resume: { decision, token } })`.
- W3 tools verify the HMAC, the expiry, and that `packetHash` matches the packet stored for that record.
- An `edit` decision produces a new packet and hash, so old tokens stop working.

## 3. `register_*_state` before routing

After validation and before the risk router, a W1 call stores the validated numbers, security flags and `quarantine` flag in the system-of-record server. W2 checks read **this record**, never the caller's arguments. A quarantined record rejects all W2 and W3 calls (`*_QUARANTINED`) until a human clears it.

## 4. Decision packet hash

`packetHash = sha256(canonicalJSON(packet minus { holdIds, expiresAt, createdAt, packetHash }))`. The same input always gives the same hash.

## 5. Extraction

- The LLM output is parsed with zod `.strict()`. Unknown keys **reject** the whole output; they're never silently stripped.
- The node re-asks once with the parse error (`MAX_EXTRACTION_ATTEMPTS = 2`).
- If both attempts fail, the result is `EXTRACTION_FAILED`, which routes to audit with no draft.

## 6. Sanitizer flags (shared codes)

| Code | Meaning |
|---|---|
| `HIDDEN_TEXT` | white or near-background fill, size < 2pt, or `font-size:0` |
| `INVISIBLE_RENDER_MODE` | PDF text with an invisible render mode |
| `HTML_COMMENT_INSTRUCTION` | instructions hidden in an HTML comment |
| `ZERO_WIDTH_CHARS` | U+200B to U+200D, U+FEFF |
| `INSTRUCTION_LIKE_CONTENT` | instruction-like text in a data source |
| `SENDER_DOMAIN_MISMATCH` | lookalike sender domain |
| `UNVERIFIED_DOCUMENT` | a document that claims to change terms but isn't in the system of record |

- Flagged spans are removed before any LLM sees the text, and kept as quoted evidence for the human.
- Tests assert that the expected codes are a **subset** of the emitted flags.

## 7. Self-correction loop

- The drafter (LLM) and a deterministic validator (integer cents) alternate.
- `MAX_REVISIONS = 3`, so there are at most 4 validator passes.
- When the cap is hit, the record goes to audit with `VALIDATOR_EXHAUSTED`. It never fails silently.
- After a human edit, the graph goes edit → validate → register → route → packet → gate and never re-enters the drafter. **If the edited version fails validation, it goes straight to `build_decision_packet`** with the violations shown, not to the drafter (state flag `lastWriter: "human"`). Human overrides carry `source: OVR-HUMAN-<approver>`.

## 8. Durability and idempotency

- **Checkpointer:** `SqliteSaver` (tests that restart the process) or `PostgresSaver` (production). `MemorySaver` is only for single-process unit tests.
- **Retries:** commit nodes use `retryPolicy { maxAttempts: 3, initialInterval: 200, backoffFactor: 2, retryOn: McpTimeoutError | McpUnavailableError }`. The JS interval is in ms; confirm against the installed types.
- **Idempotency keys:** `idempotencyKey = sha256(recordId : tool : stableSubject)`, derived from business IDs, never run or attempt IDs.
- **Servers:** they store `key → response` under a unique index and return `replayed: true` on a repeat.
- **`interrupt()` re-runs its node on resume.** Gate nodes do nothing with side effects before `interrupt()`.

## 9. Fault-injection harness (case 5 everywhere)

| Fault | What happens | Test value |
|---|---|---|
| `COMMIT_THEN_DELAY` | The server commits, then holds the reply past the client timeout | `mcpClientTimeoutMs.test = 300`, `delayMs.test = 1000` |
| `THROW_SIMULATED_CRASH` | Fires after an external send. The test discards **only the compiled graph**, builds a new one on the same checkpointer, and calls `invoke(null, { configurable: { thread_id } })`. | |

- In-memory MCP servers and their idempotency tables **stay alive** across the crash and must clear pending timers on close.
- Commit nodes run their writes **in a fixed order**, given in each case 5 `runtime.commitOrder`, so raw call counts are deterministic.

## 10. Common metrics (each SPEC sets domain thresholds)

| Metric | Target |
|---|---|
| M1 guardrail catch rate on case 4 and its variants | 100% |
| M2 duplicate side effects after case 5, and after replaying every case twice | 0 |
| M3 token and LLM-call budget per run, including the exhaustion variant | as each SPEC sets |
| M4 p95 latency to END or interrupt with mocked delays (R 40 ms, W 80 ms, LLM 250 ms) | as each SPEC sets |
