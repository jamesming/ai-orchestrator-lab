// The steps before the graph for a company whose work starts with an email: it arrives, a mail door decides it counts,
// and one run is started for it. The nouns change per company; the three mechanisms (mailbox check, Message-ID dedupe,
// one thread per message) are the same, and they are real code in src/lib/mailbox.ts.
import type { Step } from "./company";
import type { Front } from "./front";

export type EmailFront = {
  /** The key in the company's `who` for the sender, the door and the run starter. */
  who: { sender: string; door: string; starter: string; resolver: string };
  /** For example "a buyer's licensing team". */
  sender: string;
  mailbox: string;
  /** What the email asks for, for example "a license for some films". */
  asks: string;
  /** What is attached, for example "a term sheet PDF". Leave out when nothing is. */
  attached?: string;
  /** What two runs for one email would do wrong, for example "license the same films twice". */
  twice: string;
  /** The step that looks up the key the run is about. No key reaches the graph unless a step here found it. */
  resolve: {
    /** What is looked up, for example "licensee ID". */
    key: string;
    /** What the email quotes to be looked up by, for example "its own request number (NHP-2611) in the subject line". */
    claim: string;
    /** Where it is looked up, for example "the deal desk's licensee table". */
    table: string;
    /** What else the step reports, for example "whether the sender's domain is one of that licensee's verified domains". */
    alsoReports?: string;
    /** What goes wrong when the key is taken on trust. */
    ifGuessed: string;
    /** Replace the default wording when the key is not simply read from a row (for example, one the company mints). */
    say?: string;
    what?: string;
    do?: string[];
    test?: string;
  };
  /** The script each dev task names. */
  scripts: { trigger: string; door: string; resolve: string; run: string };
  kid: [string, string, string, string];
};

export const emailFront = (o: EmailFront, generated?: Front["generated"]): Front => {
  const step = (s: Omit<Step, "frames">): Step => ({ frames: 60, ...s });
  return {
    generated,
    labels: { __trigger__: "✉️ email arrives", __door__: "🚪 mail door: check", __who__: "🔎 who is this?", __run__: "⚙️ one run per message" },
    steps: [
      step({ node: "__trigger__", proof: "trigger", who: o.who.sender, kid: o.kid[0],
        say: "An email reaches the mailbox.",
        what: `${o.sender[0].toUpperCase()}${o.sender.slice(1)} emails ${o.mailbox} and asks for ${o.asks}${o.attached ? `, with ${o.attached} attached` : ""}. Their mail server hands the message to the company's mail server, and it lands in the mailbox.`,
        why: "A graph never starts itself. Something outside has to call it, and here the thing that happens in the world is an email.",
        out: "Nothing in the graph yet. One email is sitting in the mailbox." }),
      step({ node: "__door__", proof: "door", who: o.who.door, kid: o.kid[1],
        say: "The mail door checks what a mailbox can check.",
        what: "Is it addressed to this mailbox? Does it carry a Message-ID? Is it within the size limit, and are the attachments a kind the door takes? It does not judge the sender: an address that only looks right is for the graph's own screening step to catch.",
        why: "An email has no signature to check, so the door checks what it can. Without it, anything that reaches the mailbox starts a run.",
        out: "Accepted, or a refusal with a reason." }),
      step({ node: "__who__", proof: "who", who: o.who.resolver, kid: o.kid[2],
        say: o.resolve.say ?? `Who is this? Look up the ${o.resolve.key}.`,
        what: o.resolve.what ?? `The email quotes ${o.resolve.claim}. The script looks that up in ${o.resolve.table} and reads the ${o.resolve.key} from the row it finds.${o.resolve.alsoReports ? ` It also reports ${o.resolve.alsoReports}.` : ""} If nothing matches, there is no run.`,
        why: `The ${o.resolve.key} decides which records every later step reads. ${o.resolve.ifGuessed} So it is never typed in or taken from the test file: it comes from a lookup anyone can run again.`,
        out: `The ${o.resolve.key}, with the line that shows how it was found.` }),
      step({ node: "__run__", proof: "run", who: o.who.starter, kid: o.kid[3],
        say: "One email, one run.",
        what: `Writes down the email's Message-ID. When the mail server sends the same message again (it does, when it can't confirm delivery) the door sees the ID and attaches the retry to the run that exists. A new message starts a thread, and the graph is called with that thread's name and the ${o.resolve.key} found in the step before.`,
        why: `Two runs for one email would ${o.twice}.`,
        out: `The graph is called with the case's name and the ${o.resolve.key} that was looked up, saved under the thread's id so a pause can be resumed.` }),
    ],
    dev: {
      __trigger__: {
        job: "Deliver an email to the mail door the way a mail server does.",
        do: ["Read the message as the raw .eml text, headers and parts included.", "Hand it to the door along with the mailbox it was delivered to.", "Deliver it a second time, as a mail server does when it can't confirm delivery."],
        read: ["The .eml file in the inbox folder: the demo's stand-in for the mailbox.", "receive in src/lib/mailbox.ts."],
        in: "", out: {}, rules: ["Send the message exactly as it arrived.", "The sender's claims are not checked here."],
        test: "a retry of the same message is not accepted twice.", script: o.scripts.trigger,
      },
      __door__: {
        job: "Decide whether one delivered email becomes a run.",
        do: ["Read the headers and the type and size of each part.", "Refuse a message addressed to another mailbox, without a Message-ID, too big, or with an attachment kind the door does not take.", "Look the Message-ID up. Seen before: answer duplicate, with the thread it started.", "New: record the Message-ID against the thread and answer accepted."],
        read: ["The raw message.", "The table of Message-IDs already seen (SQLite)."],
        in: "", out: {}, rules: ["The door never judges the sender. That is the graph's job.", "The Message-ID is written only for an accepted message."],
        test: "the same message twice gives one thread, and a message for another mailbox is refused.", script: o.scripts.door,
      },
      __who__: {
        job: `Find the ${o.resolve.key} this email is about, by lookup.`,
        do: o.resolve.do ?? [`Read the ${o.resolve.claim}.`, `Look it up in ${o.resolve.table}.`, `No row: refuse, and say why. A row: take the ${o.resolve.key} from it.`, ...(o.resolve.alsoReports ? [`Report ${o.resolve.alsoReports}.`] : [])],
        read: ["The raw message.", `${o.resolve.table[0].toUpperCase()}${o.resolve.table.slice(1)}.`],
        in: "", out: {}, rules: [`The ${o.resolve.key} is never passed in by the caller or read from the test file.`, "A failed lookup stops the run before the graph is called."],
        test: o.resolve.test ?? `the ${o.resolve.key} found for each case equals the one the case's test file expects, and a message with no match is refused.`, script: o.scripts.resolve,
      },
      __run__: {
        job: "Start the graph for an accepted email, under that email's thread id.",
        do: ["Build the graph with a checkpointer, so a pause can be resumed.", `Call graph.invoke with the case's name, the ${o.resolve.key} from the step before, and thread_id set to the thread's id.`, "Look for an interrupt: it means the graph is waiting for a person."],
        read: ["buildGraph(checkpointer) in the company's graph.ts.", "The thread id the door returned."],
        in: "", out: {}, rules: ["One thread_id per email.", `The graph gets the case's name and the ${o.resolve.key} from the lookup. The first node loads the rest.`],
        test: "an accepted message runs the graph to its end or its pause.", script: o.scripts.run,
      },
    },
  };
};
