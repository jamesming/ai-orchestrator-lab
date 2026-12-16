import { schedulerFront } from "../schedulerFront";
import generated from "./front.generated.json";

export const FRONT = schedulerFront({
  who: { source: "system", scheduler: "scheduler", starter: "starter" },
  script: "src/fellwright/trigger.ts",
  kid: [
    "At the end of the month, the shop's bill-writing machine finishes a pile of draft bills and puts them in a tray.",
    "Every morning a helper looks in the tray for bills nobody has started on, and writes each new one's number on a list.",
    "Each new bill gets one job for the robot, once. The next morning, the same bills are already on the list, so nothing starts twice.",
  ],
}, generated as any);
