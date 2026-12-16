// Step 6: Branch B. Is there a loss-control visit in the last 24 months? If not, hold an inspector's time.
import { db, seed } from "../lib/data.js";
import type { S } from "../state.js";

export function monthsBetween(from: string, to: string) {
  const [a, b] = [new Date(from), new Date(to)];
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return b.getUTCDate() < a.getUTCDate() ? months - 1 : months;
}

export const inspectionCurrent = (lastVisit: string | null, asOf: string) =>
  !!lastVisit && monthsBetween(lastVisit, asOf.slice(0, 10)) < seed.authorityGrant.autoBindRequires.inspectionWithinMonths;

// The edge function: it only LOOKS at state and returns the name of the next node.
export const inspectionRoute = (state: S) => (inspectionCurrent(state.lastVisit, state.receivedAt) ? "draft_rating" : "place_tentative_slot");

// A "tentative" hold is a W1 write: it expires on its own and costs nothing until confirmed. (Pretend until you add inspection-mcp.)
export function placeTentativeSlot(state: S) {
  const first = db.prepare("SELECT inspector_id AS inspector, slot_date AS date FROM inspector_slots ORDER BY slot_date LIMIT 1")
    .get() as { inspector: string; date: string };
  return { slot: first, log: [`place_tentative_slot (pretend): ${first.inspector} on ${first.date}, because the last visit was ${state.lastVisit ?? "never"}`] };
}
