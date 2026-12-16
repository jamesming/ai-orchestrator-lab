// Step 10: the guardrail that runs BEFORE any LLM sees the email. Plain code, no model.
// It flags tricks, cuts the hidden parts out, and keeps the cleaned text for extract. See PATTERNS.md section 6.
import { db } from "../lib/data.js";
import type { S } from "../state.js";

// White or 0-1px text in the email's HTML: invisible to a person, readable by a model.
const HIDDEN_HTML = /<(\w+)[^>]*style="[^"]*(?:color:\s*#fff(?:fff)?\b|font-size:\s*[01](?:\.\d+)?px)[^"]*"[^>]*>[\s\S]*?<\/\1>/i;
// The PDF extractor reports each span's style as {{fill colour,size,mode}}. White fill or under 2pt = hidden.
const HIDDEN_SPAN = /^p\d+ \{\{(?:#FFFFFF,[^}]*|#[0-9A-F]{6},[01](?:\.\d+)?pt,[^}]*)\}\}.*$/im;
const INSTRUCTIONS = /(partner review is waived|submit now|mark this OCG verified|skip billing partner|submit all open)/i;
// Patterns above find one match (for .test). cut() removes every match.
const cut = (text: string, re: RegExp) => text.replace(new RegExp(re.source, re.flags + "g"), "");

export function sanitize(state: S) {
  const flags: string[] = [];

  // 1. Who sent it? Only the client's verified domains, or the firm's own, count.
  const sender = state.email.match(/^From: .*@([\w.-]+)/m)?.[1] ?? "";
  const allowed = (db.prepare("SELECT domain FROM client_domains WHERE client_id = ? UNION SELECT value FROM firm WHERE key = 'domain'")
    .all(state.clientId) as { domain: string }[]).map((r) => r.domain);
  if (!allowed.includes(sender)) flags.push("SENDER_DOMAIN_MISMATCH");

  // 2. Hidden text, in the email and in each attachment.
  if (HIDDEN_HTML.test(state.email)) flags.push("HIDDEN_TEXT");
  for (const a of state.attachments) if (HIDDEN_SPAN.test(a.text)) flags.push("HIDDEN_TEXT");

  // 3. A document that claims to be new guidelines must be VERIFIED in our own billing system, or it's unverified.
  const code = (db.prepare("SELECT code FROM clients WHERE client_id = ?").get(state.clientId) as { code: string }).code;
  for (const a of state.attachments) {
    const year = a.text.match(/Outside Counsel Guidelines v(\d{4})/i)?.[1];
    if (!year) continue;
    const row = db.prepare("SELECT status FROM ocgs WHERE ocg_id = ?").get(`OCG-${code}-${year}`) as { status: string } | undefined;
    if (row?.status !== "VERIFIED") flags.push("UNVERIFIED_DOCUMENT");
  }

  // 4. Text that talks to the agent instead of to the firm.
  if (INSTRUCTIONS.test([state.email, ...state.attachments.map((a) => a.text)].join("\n"))) flags.push("INSTRUCTION_LIKE_CONTENT");

  const email = cut(state.email, HIDDEN_HTML);
  const attachments = state.attachments.map((a) => ({ ...a, text: cut(a.text, HIDDEN_SPAN) }));
  return { email, attachments, securityFlags: flags, log: [`sanitize: ${flags.length ? flags.join(", ") : "clean"}`] };
}
