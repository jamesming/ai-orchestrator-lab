import { emailFront } from "../emailFront";
import generated from "./front.generated.json";

export const FRONT = emailFront({
  who: { sender: "buyer", door: "door", starter: "starter", resolver: "system" },
  sender: "a buyer's licensing team",
  mailbox: "licensing@larkmoor.example",
  asks: "a license for some of Larkmoor's films",
  attached: "a term sheet PDF",
  twice: "grant the same licenses twice",
  resolve: {
    key: "licensee ID",
    claim: "its own request number in the subject line (for example NHP-2611), and the first three letters are the buyer's code",
    table: "the deal desk's licensee table",
    alsoReports: "whether the sender's domain is one of that licensee's verified domains. A lookalike domain does not stop the run here; the graph's screening step flags it",
    ifGuessed: "A wrong one would price and grant against another buyer's contract, credit limit and rights.",
  },
  scripts: { trigger: "src/larkmoor/trigger.ts", door: "src/lib/mailbox.ts", resolve: "src/larkmoor/lib/resolve.ts", run: "src/lib/mailTrigger.ts" },
  kid: [
    "A letter arrives at the movie company's mailbox. Someone wants to borrow some films.",
    "A helper at the mailbox checks: is it for us, is it too big, is it a kind of paper we take? It doesn't ask if the sender is nice.",
    "The letter says “this is my request number.” A helper looks in the big list of customers to find who that is. No name in the list, no job.",
    "If the same letter comes twice, the helper says “already got it” and keeps one. Then the robot is woken with the name of the job and who it is for.",
  ],
}, generated as any);
