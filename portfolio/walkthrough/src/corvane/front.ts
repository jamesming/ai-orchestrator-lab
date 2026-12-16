import { emailFront } from "../emailFront";
import generated from "./front.generated.json";

export const FRONT = emailFront({
  who: { sender: "carrier", door: "door", starter: "starter", resolver: "system" },
  sender: "a carrier's exceptions desk",
  mailbox: "qa-excursions@corvane-cc.example",
  asks: "a decision on a shipment that went out of temperature",

  twice: "decide the same lot twice",
  resolve: {
    key: "shipment ID",
    claim: "the shipment number in the subject line (for example SH-90101)",
    table: "the shipment ledger",
    alsoReports: "whether a logger quoted in the subject is the one the ledger says rode on that shipment, and whether the sender's domain is a carrier on contract. Neither stops the run here; the graph's screening step judges the sender",
    ifGuessed: "A wrong one would decide another customer's lot.",
  },
  scripts: { trigger: "src/corvane/trigger.ts", door: "src/lib/mailbox.ts", resolve: "src/corvane/lib/resolve.ts", run: "src/lib/mailTrigger.ts" },
  kid: [
    "A note arrives at the cold-storage company's mailbox: a truck's cooler went wrong.",
    "A helper at the mailbox checks: is it for us, is it too big, is it a kind of paper we take? It doesn't ask if the sender is nice.",
    "The note says which truck load it is about. A helper looks that number up in the big book of shipments. No such load in the book, no job.",
    "If the same note comes twice, the helper says “already got it” and keeps one. Then the robot is woken with the name of the job and which load it is for.",
  ],
}, generated as any);
