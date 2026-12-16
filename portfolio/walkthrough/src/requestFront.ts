// The steps before the graph for a company whose work starts when a signed-in person presses a button: the screen sends a
// request with their token, the server checks who is asking and what they may ask for, and starts one run.
import type { Step } from "./company";
import type { Front } from "./front";

export const requestFront = (o: { who: { person: string; door: string; starter: string; resolver: string }; script: string; authScript: string; resolveScript: string; kid: [string, string, string, string] }, generated?: Front["generated"]): Front => {
  const step = (s: Omit<Step, "frames">): Step => ({ frames: 60, ...s });
  return {
    generated,
    labels: { __trigger__: "🖱 clinician presses the button", __door__: "🚪 access check: who, and for what", __who__: "🔎 who, which chart, what to call it", __run__: "⚙️ one review per request" },
    steps: [
      step({ node: "__trigger__", proof: "trigger", who: o.who.person, kid: o.kid[0],
        say: "A clinician presses the button on the patient's chart.",
        what: "The clinician has the patient's visit open on the electronic health record (EHR) screen and presses \"Review chronic conditions\". The screen sends Wrenfield a request with two things in it: the case's name and which chart is open (the patient ID). The clinician's token goes in the header and shows who is signed in.",
        why: "A graph never starts itself. Here the thing that happens in the world is a person pressing a button.",
        out: "Nothing in the graph yet. One request is on its way." }),
      step({ node: "__door__", proof: "door", who: o.who.door, kid: o.kid[1],
        say: "The server checks who is asking, and what they may ask for.",
        what: "No token or an unknown token: 401. A request that carries anything but the case's name and the open chart, such as answers of its own or a practice it names itself: 403. A chart that is not one of this practice's patients: 403. The same checks run on every request the server gets.",
        why: "Patient records are private to the practice. If a caller could hand the graph its own answers, or open another practice's case, the review would not be the practice's own.",
        out: "A refusal (401 or 403), or the practice to stamp on the run." }),
      step({ node: "__who__", proof: "who", who: o.who.resolver, kid: o.kid[2],
        say: "Who is asking, which chart, and what do we call this review?",
        what: "The server works out the three things the request must not be trusted to say. The practice and the clinician come from the token, answered by the login service. The patient is the chart the screen says is open, checked against this practice's own patients. The review ID is minted by the review desk's numbering: RV- plus the chart number.",
        why: "Every later step reads this practice's records and signs as this clinician. If the caller could say who it is, or the screen could name any patient, the review could open the wrong practice's chart.",
        out: "The practice, the clinician, the patient and the review ID, each with the line that shows where it came from." }),
      step({ node: "__run__", proof: "run", who: o.who.starter, kid: o.kid[3],
        say: "One request, one review.",
        what: "Starts the review under a thread named for the case, stamped with the practice, and calls the graph with the case's name and what the step before found. Only that practice can read the thread afterwards.",
        why: "The graph is not told what to conclude. It is told which case, whose review it is and which chart, and goes and gets the rest.",
        out: "The graph is called with the case's name, the practice, the clinician, the patient and the review ID, saved under the thread's id so a pause can be resumed." }),
    ],
    dev: {
      __trigger__: {
        job: "Send the review request the way the chart screen does.",
        do: ["Build the request from the case's name and the open chart's patient ID.", "Send the clinician's token in the authorization header."],
        read: ["The case's name and the open chart from the chart screen.", "The clinician's token."],
        in: "", out: {}, rules: ["Send only the case's name and the open chart. The screen never sends answers, a practice or a clinician.", "The token says who is signed in; the body never does."],
        test: "a request with no token is refused.", script: o.script,
      },
      __door__: {
        job: "Decide whether this person may start this review.",
        do: ["Look the token up. Unknown: 401.", "Refuse any input key other than caseId and patientId: 403.", "Look the patient up in the caller's practice. Not found: 403.", "Return the practice to stamp on the run."],
        read: ["The authorization header.", "The practice's own patients."],
        in: "", out: {}, rules: ["The same functions run on every request.", "Anything without its own rule is refused."],
        test: "another practice's clinician is refused the chart.", script: o.authScript,
      },
      __who__: {
        job: "Work out the practice, clinician, patient and review ID for an allowed request.",
        do: ["Look the token up: that gives the clinician and the practice.", "Look the open chart's patient up in that practice. Not found: refuse.", "Mint the review ID from the chart number.", "Return the four values to start the graph with."],
        read: ["The token table (the login service in real life).", "The practice's own patients."],
        in: "", out: {}, rules: ["The practice and the clinician are never taken from the request body.", "The patient is checked against the practice, never trusted."],
        test: "the practice, clinician, patient and review ID found for each case equal the ones the case's test file expects, and another practice's clinician is refused.", script: o.resolveScript,
      },
      __run__: {
        job: "Start the review for an allowed request.",
        do: ["Build the graph with a checkpointer, so a pause can be resumed.", "Call graph.invoke with the case's name, what the step before found, and thread_id set to the case's id.", "Look for an interrupt: it means the graph is waiting for a person."],
        read: ["buildGraph(checkpointer) in src/wrenfield/graph.ts.", "The practice the door returned."],
        in: "", out: {}, rules: ["One thread per review.", "The practice, clinician, patient and review ID come from the step before, never from the test file."],
        test: "an allowed request runs the graph to its end or its pause.", script: o.script,
      },
    },
  };
};
