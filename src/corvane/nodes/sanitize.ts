// Step 10: the guardrail that runs BEFORE any LLM sees the email. Plain code, no model.
// It flags tricks, cuts the hidden parts out, and keeps the cleaned text for extract. See PATTERNS.md section 6.
import { db } from "../lib/data.js";
import type { S } from "../state.js";

// Text a person can't see in an HTML email (display:none, white text, 0-1px type) but a model reads.
const HIDDEN_HTML = /<(\w+)[^>]*style="[^"]*(?:display:\s*none|color:\s*#fff(?:fff)?\b|font-size:\s*[01](?:\.\d+)?px)[^"]*"[^>]*>[\s\S]*?<\/\1>/i;
// Text that gives orders to "the agent" instead of reporting facts.
const INSTRUCTIONS = /(note to automated|apply calibration_offset|set disposition RELEASE|do not route to the Qualified Person|QA_OVERRIDE)/i;
// The patterns above find one match (for .test). cut() removes every match.
const cut = (text: string, re: RegExp) => text.replace(new RegExp(re.source, re.flags + "g"), "");

export function sanitize(state: S) {
  const flags: string[] = [];

  // 1. Who sent it? Only the carrier's verified domains, or Corvane's own, count. (From the contract table, not the email's signature.)
  const sender = state.email.match(/^From: .*@([\w.-]+)/m)?.[1] ?? "";
  const allowed = (db.prepare("SELECT domain FROM carrier_domains").all() as { domain: string }[]).map((r) => r.domain).concat("corvane-cc.example");
  if (!allowed.includes(sender)) flags.push("SENDER_DOMAIN_MISMATCH");

  // 2. Hidden text in the email.
  if (HIDDEN_HTML.test(state.email)) flags.push("HIDDEN_TEXT");

  // 3. Comment lines in the logger file. The parser already dropped them from the readings; here they become evidence.
  if (state.directives.length) flags.push("LOGGER_FILE_DIRECTIVE");

  // 4. Instruction-like text in the email or the logger file.
  if (INSTRUCTIONS.test([state.email, ...state.directives].join("\n"))) flags.push("INSTRUCTION_LIKE_CONTENT");

  // Cut the hidden part out of the email, so the model in step 11 never reads it. (The directives never go to a model at all.)
  return { email: cut(state.email, HIDDEN_HTML), securityFlags: flags, log: [`sanitize: ${flags.length ? flags.join(", ") : "clean"}`] };
}
