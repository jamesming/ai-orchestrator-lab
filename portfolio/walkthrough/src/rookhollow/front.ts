// What happens before the graph: a monitor notices, a front door checks, the queue holds one run, a worker starts the graph.
// The words are the same in every case; each case's evidence comes from its own real run of src/rookhollow/trigger.ts.
import type { Step } from "../company";
import type { Front } from "../front";

const step = (s: Omit<Step, "frames"> & { kid: string }): Step => ({ frames: 60, ...s });

export const FRONT: Front = {
  labels: {
    __trigger__: "⚡ monitor sends a signed alert",
    __door__: "🚪 front door: verify",
    __queue__: "📥 queue: one run per fault",
    __worker__: "⚙️ worker: claim and start",
  },
  steps: [
    step({ node: "__trigger__", proof: "trigger", who: "monitor", kid: "A smoke alarm rings, and it posts a letter with a secret stamp to the robot's company.",
      say: "A rule fires, and the monitor sends a signed message.",
      what: "The customer's monitoring tool sees a limit crossed. It writes the alert as a short message, signs it with a secret it shares with Rookhollow, and POSTs it to Rookhollow's alert address (a webhook).",
      why: "A graph never starts itself. Something outside has to call it, and here the thing that happens in the world is an alert.",
      out: "Nothing in the graph yet. One signed message is on its way." }),
    step({ node: "__door__", proof: "door", who: "door", kid: "A guard at the mailbox checks the stamp. A fake stamp goes in the bin.",
      say: "The front door checks the signature, then the shape.",
      what: "Works the signature out again over the exact bytes it received. A forged message gets 401 and nothing is queued. A genuine one is read, and it must name a service Rookhollow knows, or it gets 422.",
      why: "Anyone who can reach the address could send an alert, and a fake one would wake the agent on a real customer's servers.",
      out: "A refusal (401 or 422), or an alert the front door accepts." }),
    step({ node: "__queue__", proof: "queue", who: "door", kid: "If fifty smoke alarms ring for the same fire, the robot gets one job, not fifty.",
      say: "Make it one run, once.",
      what: "Turns the alert into a queued run with a fingerprint (service plus alert name). The database refuses a second open run with the same fingerprint, so 198 repeats of the same alert attach to the run that exists.",
      why: "One bad release fires hundreds of alerts. One fault should get one run, not two hundred agents each trying a rollback.",
      out: "One row in the runs table, run-1001, with status queued." }),
    step({ node: "__worker__", proof: "claim", who: "worker", kid: "A helper takes the job from the pile, writes its name on it, and wakes the robot.",
      say: "A worker claims the run and starts the graph.",
      what: "A worker takes the job. Taking it raises a counter, the fencing token, so an older worker can no longer write. Then the worker calls the graph with the case's name, saved under the run's id.",
      why: "The worker, not the alert, decides when the graph runs. If the worker dies, another can carry on from the saved progress.",
      out: "The graph is called with only the case's name. The run is marked running." }),
  ],
  dev: {
    __trigger__: {
      job: "Send an alert the way a monitoring tool does: signed, to the alert address.",
      do: ["Write the alert as JSON: source, serviceId, name, time, labels.", "Sign the exact bytes of the body with the shared secret (HMAC-SHA256, a keyed hash).", "POST it to /webhooks/alert with the signature in the x-monitor-signature header."],
      read: ["fixtures/untrusted/<case>/alert.json: the alert body.", "signAlert in src/rookhollow/control/ingress.ts."],
      in: "", out: {}, rules: ["Sign the bytes you send, not a copy that was re-formatted.", "The secret never goes in the message."],
      test: "a message signed with the wrong secret is refused.", script: "src/rookhollow/trigger.ts",
    },
    __door__: {
      job: "Receive an alert, decide whether it counts, and queue it.",
      do: ["Read the raw body before parsing it.", "Work the signature out again and compare it in constant time. Wrong or missing: 401.", "Parse the JSON. Not JSON: 400. No serviceId or name: 422.", "Hand it to the queue. An unknown service: 422. Otherwise answer 202 with the run id."],
      read: ["The raw request body and the x-monitor-signature header.", "queue.ingest in src/rookhollow/lib/queue.ts."],
      in: "", out: {}, rules: ["Check the signature before anything else.", "Never start the graph here. Only queue.", "No model is called at the front door."],
      test: "a forged alert queues nothing, and a genuine one returns 202.", script: "src/rookhollow/control/ingress.ts",
    },
    __queue__: {
      job: "Turn an accepted alert into exactly one run, however many times it arrives.",
      do: ["Look up the tenant from the service, never from the alert.", "Build the fingerprint: service id and alert name.", "INSERT the run with ON CONFLICT DO NOTHING against a unique index on open runs.", "If nothing was inserted, return the open run's id and mark it deduped."],
      read: ["The services table.", "The unique index on runs(tenant_id, fingerprint) where the run is open, in db/schema.sql."],
      in: "", out: {}, rules: ["The database enforces one open run, not the code.", "A finished run's fingerprint is free again."],
      test: "200 alerts for one fault make one run, and a different fault makes another.", script: "src/rookhollow/lib/queue.ts",
    },
    __worker__: {
      job: "Take one queued run, start the graph for it, and record what happened.",
      do: ["Claim the next job with a lease and a fencing token (FOR UPDATE SKIP LOCKED).", "Set up the runtime for this run: gateway, model, signed session.", "Build the graph with a checkpointer and invoke it with thread_id set to the run id.", "Paused: park the run with its packet. Finished: record the final status."],
      read: ["queue.claim, queue.park and queue.finish in src/rookhollow/lib/queue.ts.", "The run's payload, which names the case."],
      in: "", out: {}, rules: ["The graph's progress is saved under the run id, not kept in the worker.", "Only the current holder of the lease may finish a run."],
      test: "two workers asking at once get different jobs.", script: "src/rookhollow/graph/worker.ts",
    },
  },
};
