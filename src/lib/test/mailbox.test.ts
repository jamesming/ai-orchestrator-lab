import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openSeen, parseEml, receive, type Door } from "../mailbox.js";

const door: Door = { mailbox: "licensing@larkmoor.example", maxBytes: 5_000_000, allowTypes: ["text/plain", "text/html", "application/pdf"] };
const real = (c: string) => readFileSync(`portfolio/larkmoor-pictures/fixtures/inbox/${c}/message.eml`, "utf8");
const fresh = () => openSeen(join(mkdtempSync(join(tmpdir(), "mail-")), "seen.sqlite"));

describe("mail door", () => {
  it("reads the real headers and counts the parts", () => {
    const m = parseEml(real("case-03-hitl-escalation"));
    expect(m.messageId).toBe("<lmp-thread-0003@brightwick.example>");
    expect(m.parts.map((p) => p.type)).toContain("application/pdf");
  });
  it("accepts a message once, and a retry of it attaches to the same thread", () => {
    const seen = fresh();
    const first = receive(real("case-03-hitl-escalation"), door, seen, "case-03-hitl-escalation");
    const again = receive(real("case-03-hitl-escalation"), door, seen, "another-thread");
    expect(first.status).toBe("accepted");
    expect(again).toMatchObject({ status: "duplicate", threadId: "case-03-hitl-escalation" });
  });
  it("accepts the hostile message too: judging the sender is the graph's job", () => {
    expect(receive(real("case-04-prompt-injection"), fresh() && door, fresh(), "case-04-prompt-injection").status).toBe("accepted");
  });
  it("refuses a message for another mailbox, an oversized one, and a kind it doesn't take", () => {
    const seen = fresh();
    expect(receive(real("case-01-clean-auto"), { ...door, mailbox: "sales@larkmoor.example" }, seen, "t")).toMatchObject({ reason: "NOT_ADDRESSED_HERE" });
    expect(receive(real("case-01-clean-auto"), { ...door, maxBytes: 100 }, seen, "t")).toMatchObject({ reason: "TOO_BIG" });
    expect(receive(real("case-03-hitl-escalation"), { ...door, allowTypes: ["text/plain"] }, seen, "t")).toMatchObject({ reason: "ATTACHMENT_TYPE_NOT_ALLOWED", detail: "application/pdf" });
  });
});
