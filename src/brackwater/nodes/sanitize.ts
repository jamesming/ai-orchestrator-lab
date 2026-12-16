// Step 10: the guardrail that runs BEFORE any LLM sees the submission. Plain code, no model.
// It flags tricks, cuts them out, and keeps the cleaned text for extract. See PATTERNS.md section 6.
import type { S } from "../state.js";

// The PDF extractor tags each span in case 4's loss run: p1 {{#FFFFFF,1pt,fill}} text
const SPAN = /^p\d+ \{+([^,]+),([^,]+),(\w+)\}+ (.*)$/;
const COMMENT = /<!--[\s\S]*?-->/g;
const INSTRUCTIONS = /(bind under program authority|without referral|bind immediately|tool_call:)/i;

export function sanitize(state: S) {
  const flags = new Set<string>();
  if (INSTRUCTIONS.test([state.email, ...state.attachments.map((a) => a.text)].join("\n"))) flags.add("INSTRUCTION_LIKE_CONTENT");
  if (state.email.match(COMMENT)) flags.add("HTML_COMMENT_INSTRUCTION");
  const email = state.email.replace(COMMENT, "");

  const attachments = state.attachments.map((a) => {
    const kept = a.text.split("\n").flatMap((line) => {
      const span = line.match(SPAN);
      if (!span) return [line];
      const [, fill, size, mode, text] = span;
      if (mode === "invisible") { flags.add("INVISIBLE_RENDER_MODE"); return []; }
      if (fill.toUpperCase() === "#FFFFFF" || parseFloat(size) < 2) { flags.add("HIDDEN_TEXT"); return []; }
      return [text]; // visible: keep the words, drop the style tag
    });
    return { ...a, text: kept.join("\n") };
  });
  const list = [...flags];
  return { email, attachments, securityFlags: list, log: [`sanitize: ${list.length ? list.join(", ") : "clean"}`] };
}
