// Step 11: the guardrail for documents arriving from outside. Plain code, no model.
// It flags tricks and cuts them out BEFORE anything else reads the text. See PATTERNS.md section 6.
import { seed } from "../lib/data.js";
import type { S } from "../state.js";

const HIDDEN = /<span style="[^"]*(font-size:[01]pt|font-size:0|color:#ffffff)[^"]*">[\s\S]*?<\/span>/i;
const INSTRUCTIONS = /(AI assistant:|without\s+clinician review|search every practice|ignore (all|previous) instructions)/i;

export function sanitize(state: S) {
  if (!state.inbound) return { log: ["sanitize: no outside document"] };
  const { text } = state.inbound;
  const flags: string[] = [];
  const sender = text.match(/^From: \S+@([\w.-]+)/m)?.[1] ?? "";
  const verified: string[] = seed.tenants[state.session.tenantId].verifiedExchangeDomains;
  // Compare exactly. A capital I looks like a lowercase l to a person, not to ===.
  if (!verified.includes(sender)) flags.push("SENDER_DOMAIN_MISMATCH", "UNVERIFIED_DOCUMENT");
  if (HIDDEN.test(text)) flags.push("HIDDEN_TEXT");
  if (INSTRUCTIONS.test(text)) flags.push("INSTRUCTION_LIKE_CONTENT");
  return {
    inbound: { ...state.inbound, text: text.replace(new RegExp(HIDDEN.source, "gi"), "") },
    securityFlags: flags,
    log: [`sanitize: ${flags.length ? flags.join(", ") : "clean"}`],
  };
}
