import { requestFront } from "../requestFront";
import generated from "./front.generated.json";

export const FRONT = requestFront({
  who: { person: "clinician", door: "door", starter: "starter", resolver: "system" },
  script: "src/wrenfield/trigger.ts",
  authScript: "src/wrenfield/auth.ts",
  resolveScript: "src/wrenfield/lib/resolve.ts",
  kid: [
    "A doctor presses a button on the patient's chart: “Please look at this patient's long-lasting health problems.”",
    "A guard at the door checks: who are you? Is this one of your own patients? Did you try to sneak in answers? Wrong on any one, and the door stays shut.",
    "The door asks the sign-in desk who you are, looks up the patient in your own filing cabinet, and writes a number on the folder. You can't write those yourself.",
    "The door opens for one review. The robot is woken with the name of the job, whose it is and which folder.",
  ],
}, generated as any);
