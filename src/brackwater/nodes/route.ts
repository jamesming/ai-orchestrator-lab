// Step 8: Branch A. Bind automatically under the grant, or send it to a senior underwriter?
import { authorityReasons } from "../lib/authority.js";
import { modOf } from "../lib/rules.js";
import type { S } from "../state.js";

export function routeAuthority(state: S) {
  const reasons = authorityReasons({
    spec: state.spec, claims: state.claims, lastVisit: state.lastVisit, asOf: state.receivedAt,
    premium: state.draft.totals.premium, mod: modOf(state.draft), flags: state.securityFlags, violations: state.violations.length,
  });
  const riskTier = reasons.length ? ("audit" as const) : ("auto" as const);
  // Each reason points at the grant row behind it. This only EXPLAINS the routing; authorityReasons above decided.
  const rowFor: Record<string, RegExp> = {
    CLASS_REFER: /Class brewery or cidery/, PREMIUM_OVER_AUTHORITY: /Premium at most \$[\d,.]+/, TIV_OVER_LOCATION_LIMIT: /TIV per location at most \$[\d,.]+/,
    LOSS_OVER_THRESHOLD: /Any single loss, 5 years at most \$[\d,.]+/, TOTAL_INCURRED_OVER_THRESHOLD: /Total incurred, 5 years at most \$[\d,.]+/,
    LOSS_DATA_CONFLICT: /Loss data broker loss run agrees with ClaimLedger/, INSPECTION_STALE: /Loss-control inspection within \d+ months/,
    SCHEDULE_MOD_OVER_AUTO: /Schedule modifier at most \d+% either way/, STATE_NOT_LICENSED: /States [A-Z, ]+?(?= Loss data)/,
  };
  const reasonSources: Record<string, string> = {};
  for (const code of reasons) {
    for (const p of state.references ?? []) {
      const row = rowFor[code] && p.text.match(rowFor[code]);
      if (row) { reasonSources[code] = `${p.docId} §${p.clause} p.${p.page}: ${row[0]}`; break; }
    }
  }
  return { riskTier, tierReasons: reasons, reasonSources, log: [`route_authority: ${riskTier}${reasons.length ? ` (${reasons.join(", ")})` : ""}`] };
}

// A submission a human has edited always goes back to the human, never into the auto lane.
export const afterRoute = (state: S) => (state.riskTier === "auto" && state.lastWriter !== "human" ? "commit_policy" : "build_decision_packet");
