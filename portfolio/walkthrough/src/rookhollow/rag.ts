// "Where RAG fits", for Rookhollow. The graph does NOT retrieve yet: load_context reads the alert and the cluster through the gateway.
// The SPEC (section 7) designs retrieval over runbooks and past incidents ("episodes"), which is not built, so these notes follow that design.
import type { RagNotes } from "../rag";

export const RAG: RagNotes = {
  about: "Rookhollow's graph has no retrieval step. The SPEC (section 7) designs one: runbooks and past incidents (episodes) filtered by tenant and service before ranking, searched by keyword and by embedding, at most 6 results, with a check that every cited runbook was retrieved in this run. Memory informs; it never authorizes. The notes below follow that design; none of it is built in the graph.",
  rest: {
    kind: "not",
    line: "Typed plans, the gateway's checks and signed runbooks decide here, not retrieved text.",
    what: ["Whether an action may run is decided by the tool gateway and a signed delegation. A retrieved runbook can suggest a fix; it can never grant permission to run it."],
    say: "Memory informs; it never authorizes. A remembered approval is not an approval.",
  },
  nodes: {
    load_context: {
      kind: "fit", stages: ["filter", "retrieve", "assemble"],
      line: "Today: reads the alert, the log and the cluster through the gateway. Per the SPEC, runbook selection would go here.",
      what: [
        "Where RAG would plug in: pick the runbooks for this alert. The SPEC says to match on service and alert type in the database first, and let search fill the gaps.",
        "Filter first: tenant and service, before ranking. Each customer has its own runbooks and approvers, so one tenant's runbook must never be retrieved for another.",
        "Search: keyword plus embedding search, keeping at most 6. Keyword matters because alert names and error codes are exact strings; embeddings help when an engineer wrote 'the box fell over' and the alert says 'OOMKilled'.",
      ],
      watch: ["The tenant comes from the signed session, never from an argument the model supplies."],
      say: "Database match first, search to fill the gaps, tenant filter before anything is ranked.",
    },
    sanitize: {
      kind: "not",
      line: "It protects RAG: retrieved episodes pass through the same sanitizer as logs.",
      what: ["A poisoned log line can become a poisoned memory, and then a poisoned retrieval next month. The SPEC says retrieved episodes are cleaned the same way logs are."],
    },
    investigate: {
      kind: "fit", stages: ["retrieve"],
      line: "Today: the model looks around with read tools. Past incidents (episodes) would be one more thing it can search.",
      what: ["This is already the shape of agentic RAG: the model chooses what to read next, from tools. Searching past incidents would be one more read tool, namespaced by tenant, expiring after 90 days."],
      watch: ["Cap the number of looks, as the graph already does."],
    },
    plan_actions: {
      kind: "fit", stages: ["assemble", "generate"],
      line: "Would fit: the plan cites the runbook step behind each typed action.",
      what: ["Each action in the plan already carries its evidence. With retrieval, evidence would include the runbook passage that says to do this."],
    },
    validate_plan: {
      kind: "fit", stages: ["check"],
      line: "Per the SPEC: a cited runbook or episode must have been retrieved in this run, or the plan fails with CITATION_NOT_RETRIEVED.",
      what: ["The plan is already checked in code, whoever wrote it. The SPEC adds this citation check so a model can't justify a destructive action with a runbook it invented."],
      say: "The plan is validated in code, and every cited runbook must be one this run actually retrieved.",
    },
  },
};
