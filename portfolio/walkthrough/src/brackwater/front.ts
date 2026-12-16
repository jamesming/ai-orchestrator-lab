import { emailFront } from "../emailFront";
import generated from "./front.generated.json";

export const FRONT = emailFront({
  who: { sender: "broker", door: "door", starter: "starter", resolver: "system" },
  sender: "a broker",
  mailbox: "submissions@brackwater-su.example",
  asks: "cover for a business",
  attached: "an application PDF",
  twice: "quote and bind the same business twice",
  resolve: {
    key: "submission ID and received time",
    claim: "the sender's address and the email's own Date header",
    table: "the policy-admin system's broker table",
    say: "Who sent it, and what do we call it?",
    what: "The script searches the policy-admin system's broker table for the sender's domain, and gets the broker (BRK-11 is Cascade Taproom Insurance Brokers). A domain that is not a known broker gets no run. The received time is the email's own Date header, converted to UTC. The submission ID is minted by the submission desk's numbering (SUB-2026-4101 is the first message to arrive), and the step shows the rule.",
    ifGuessed: "A wrong one would quote, bind and email a broker's money against another business's file.",
    do: ["Read the sender's address and the Date header.", "Look the sender's domain up in the broker table. No row: refuse, and say why.", "Convert the Date header to UTC. That is the received time.", "Mint the submission ID from the message's place in the mailbox's arrival order."],
    test: "the submission ID and received time found for each case equal the ones the case's test file expects, and a sender who is not a known broker is refused.",
  },
  scripts: { trigger: "src/brackwater/trigger.ts", door: "src/lib/mailbox.ts", resolve: "src/brackwater/lib/resolve.ts", run: "src/lib/mailTrigger.ts" },
  kid: [
    "A letter arrives at the insurance company's mailbox. Someone wants cover for their business.",
    "A helper at the mailbox checks: is it for us, is it too big, is it a kind of paper we take? It doesn't ask if the sender is nice.",
    "A helper looks at who wrote it, finds that company in the list of brokers we know, and writes a number on the folder. No name in the list, no job.",
    "If the same letter comes twice, the helper says “already got it” and keeps one. Then the robot is woken with the name of the job and the folder number.",
  ],
}, generated as any);
