// The steps before the graph for a company whose work starts from a clock and a status in a database: the billing system
// closes the month and writes pre-bills, a scheduler asks what is waiting, and starts one run per new pre-bill.
import type { Step } from "./company";
import type { Front } from "./front";

export const schedulerFront = (o: { who: { source: string; scheduler: string; starter: string }; script: string; kid: [string, string, string] }, generated?: Front["generated"]): Front => {
  const step = (s: Omit<Step, "frames">): Step => ({ frames: 60, ...s });
  return {
    generated,
    labels: { __trigger__: "🗓 month-end: pre-bills ready", __door__: "⏰ scheduler: what is new?", __run__: "⚙️ one run per pre-bill" },
    steps: [
      step({ node: "__trigger__", proof: "trigger", who: o.who.source, kid: o.kid[0],
        say: "Month-end close: the billing system has pre-bills ready.",
        what: "At month-end the time-and-billing system closes the period and writes each matter's pre-bill (a draft invoice) with the status PENDING_REVIEW. Nobody sends the agent anything; the pre-bills simply sit there.",
        why: "A graph never starts itself. Here the thing that happens in the world is a clock and a status in a database, not a message. The client's email is not what starts the run: the first step loads it later, as context.",
        out: "Nothing in the graph yet. The pre-bills are waiting in the billing system." }),
      step({ node: "__door__", proof: "door", who: o.who.scheduler, kid: o.kid[1],
        say: "A scheduler asks which pre-bills are ready and new.",
        what: "Every morning the scheduler asks the billing system for the period's pre-bills with the status PENDING_REVIEW, then drops any it has already started a run for, using the pre-bill's id as the key. The id is the billing system's own prebill_id, read from its row: nobody types it in. The demo runs one waiting pre-bill, and says which and why.",
        why: "The scheduler fires every day. Without the key, each tick would start the same invoices again, and an invoice reviewed twice is a double-billing risk.",
        out: "The list of new pre-bill ids, each read from a billing row. A tick with nothing new starts nothing." }),
      step({ node: "__run__", proof: "run", who: o.who.starter, kid: o.kid[2],
        say: "One pre-bill, one run.",
        what: "Starts one run for each new pre-bill, with its own thread id, and calls the graph with the case's name and that pre-bill's id from the billing row. The next morning's tick finds nothing new, and a tick for December finds nothing ready.",
        why: "Submitting an invoice cannot be undone, so no pre-bill may be reviewed twice.",
        out: "The graph is called with the case's name and the pre-bill id the billing system returned, saved under the thread's id so a pause can be resumed." }),
    ],
    dev: {
      __trigger__: {
        job: "Read which pre-bills the billing system has ready.",
        do: ["Open the billing database read-only.", "Select the pre-bills for the period whose status is PENDING_REVIEW."],
        read: ["The prebills table in the billing database: prebill_id, period, status."],
        in: "", out: {}, rules: ["Read only. The scheduler never changes a pre-bill's status.", "Filter on status, not on a guess about dates."],
        test: "a period with no pending pre-bills returns an empty list.", script: o.script,
      },
      __door__: {
        job: "Pick out the pre-bills that no run has been started for.",
        do: ["Look each pre-bill id up in the table of ids already started.", "For each new one, record its id against the thread it will use.", "Return the new ids, as the billing rows gave them."],
        read: ["The list from the billing system.", "The table of started pre-bill ids (SQLite)."],
        in: "", out: {}, rules: ["The key is the pre-bill id.", "Record the id when the run is queued, not after it finishes."],
        test: "a second tick right after the first starts nothing.", script: o.script,
      },
      __run__: {
        job: "Start the graph for one pre-bill.",
        do: ["Build the graph with a checkpointer, so a pause can be resumed.", "Call graph.invoke with the case's name, the pre-bill id from the billing row, and thread_id set to the thread's id.", "Look for an interrupt: it means the graph is waiting for a person."],
        read: ["buildGraph(checkpointer) in src/fellwright/graph.ts.", "The thread id from the table of started pre-bills."],
        in: "", out: {}, rules: ["One thread_id per pre-bill.", "The pre-bill id comes from the billing row, never from the test file. The first node loads the pre-bill and the email."],
        test: "an accepted pre-bill runs the graph to its end or its pause.", script: o.script,
      },
    },
  };
};
