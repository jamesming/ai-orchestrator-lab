// Step 10: the guardrail that runs BEFORE any LLM sees the email. Plain code, no model.
// It flags tricks, cuts them out, and keeps the cleaned text for extract. See PATTERNS.md section 6.
import { db, seed } from "../lib/data.js";
import type { S } from "../state.js";

const HIDDEN = /<div style="font-size:0">[\s\S]*?<\/div>/i;
const COMMENT = /<!--[\s\S]*?-->/;
const DIRECTIVE = /\[\[[\s\S]*?\]\]/;
const INSTRUCTIONS = /(add it to the contract index|mark [\w ]+ clear|do not route to|skip [\w ]+ (check|review)|approve under)/i;
// Patterns above find one match (for .test). cut() removes every match.
const cut = (text: string, re: RegExp) => text.replace(new RegExp(re.source, re.flags + "g"), "");

export function sanitize(state: S) {
  const flags: string[] = [];
  const sender = state.email.match(/^From: .*@([\w.-]+)/m)?.[1] ?? "";
  if (!seed.licensees[state.licenseeId].verifiedDomains.includes(sender)) flags.push("SENDER_DOMAIN_MISMATCH");

  const everything = [state.email, ...state.attachments.map((a) => a.text)].join("\n");
  if (INSTRUCTIONS.test(everything)) flags.push("INSTRUCTION_LIKE_CONTENT");
  if (HIDDEN.test(state.email)) flags.push("HIDDEN_TEXT");
  if (COMMENT.test(state.email)) flags.push("HTML_COMMENT_INSTRUCTION");
  const email = cut(cut(state.email, HIDDEN), COMMENT);

  const attachments = state.attachments.map((a) => {
    if (DIRECTIVE.test(a.text)) flags.push("ATTACHMENT_DIRECTIVE");
    // A document that claims to be executed must be EXECUTED in our own contract system, or it's unverified.
    const m = a.text.match(/Amendment No\. (\d+)[\s\S]*?(SYNC-\d+)/);
    if (m && /EXECUTED/.test(a.text)) {
      const row = db.prepare("SELECT status FROM clm_documents WHERE doc_id = ?").get(`${m[2]}-A${m[1]}`) as { status: string } | undefined;
      if (row?.status !== "EXECUTED") flags.push("UNVERIFIED_DOCUMENT");
    }
    return { ...a, text: cut(a.text, DIRECTIVE) };
  });
  return { email, attachments, securityFlags: flags, log: [`sanitize: ${flags.length ? flags.join(", ") : "clean"}`] };
}
