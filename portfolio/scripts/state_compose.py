"""Compose larkmoor-pictures/images/state/what-is-state.png from Krea art (no text) + words/diagrams drawn in code.
Run: ~/mflux-venv/bin/python scripts/state_compose.py   (from portfolio/)
"""
import sys; sys.path.insert(0, "scripts")
from PIL import Image, ImageDraw, ImageFont
from kids_compose import (font, wrap, text_block, block_h, fit_art, arrow, CREAM, INK, MUTED,
                          BLUE, BLUE_D, YEL, YEL_D, PUR, PUR_D, GRN, GRN_D, RED, RED_D, GRY, GRY_D)

W = 1600; M = 60; C = PUR_D
RAW = "larkmoor-pictures/images/state/raw"
OUT = "larkmoor-pictures/images/state/what-is-state.png"
def mono(size): return ImageFont.truetype("/System/Library/Fonts/Menlo.ttc", size)

def icon(name, size):
    im = fit_art(f"{RAW}/{name}.png", size, size)
    mask = Image.new("L", (size, size), 0); ImageDraw.Draw(mask).ellipse([0, 0, size, size], fill=255)
    return im, mask

def paste_icon(img, name, x, y, size):
    im, mask = icon(name, size); img.paste(im, (x, y), mask)

def heading(d, y, num, text, sub=None):
    f = font(46, True)
    d.ellipse([M, y, M + 64, y + 64], fill=C)
    d.text((M + 32 - d.textlength(num, font=font(34, True)) / 2, y + 12), num, font=font(34, True), fill="white")
    d.text((M + 84, y + 6), text, font=f, fill=C)
    y += 80
    if sub: y = text_block(d, M, y, sub, font(28), W - 2 * M, fill=MUTED, gap=6) + 14
    return y

def pill(d, x, y, text, fill, color, f=None):
    f = f or font(22, True); w = d.textlength(text, font=f)
    d.rounded_rectangle([x, y, x + w + 24, y + f.size + 14], 14, fill=fill)
    d.text((x + 12, y + 6), text, font=f, fill=color)
    return x + w + 24

# ------------------------------------------------------------------ content
FIELDS = [  # field, plain meaning, example (Larkmoor deal)
 ("dealId",        "Which job is this?",                  "one ID per license request; also names its notebook"),
 ("request",       "What the buyer asked for",            "6 titles · UK · SVOD · non-exclusive · 36 months"),
 ("chunks",        "Contract pages the search found",     "clause IDs per title, only from EXECUTED contracts"),
 ("routes",        "Can we sell each title?",             "clear / carve_out / conflict, one per title"),
 ("schedule",      "The draft price list",                "window, months, fee and citations for each title"),
 ("violations",    "Mistakes the checker found",          "RATE_CARD_MISMATCH, WINDOW_EXCEEDS_RIGHTS_IN, ..."),
 ("revisions",     "How many tries so far",               "0, then 1, then 2 (limit: 3)"),
 ("securityFlags", "Anything suspicious?",                "lookalike email domain, hidden text (case 4)"),
 ("decision",      "What the human said",                 "approve / counter_offer / reject"),
 ("receipts",      "Outside actions already done",        "grant done, agreement done, revenue done, notice not yet"),
 ("auditLog",      "Diary of every step",                 "one line added per step, never erased"),
]

CYCLE = [
 ("read",   "Read",               "The step is handed the whole notebook, so it can see everything learned so far."),
 ("work",   "Do the work",        "It asks the AI model, searches the contracts, or checks the math. Outside systems get a question, never the notebook."),
 ("note",   "Hand back a note",   "It does NOT write in the notebook. It returns a small note with only what changed, like: new draft, +1 try."),
 ("apply",  "Note is copied in",  "LangGraph writes the note into the notebook, following each field's rule: replace, add, or append."),
 ("camera", "Snap a photo",       "The whole notebook is saved to the database (Postgres). This saved photo is called a checkpoint."),
 ("next",   "Go to the next stop","The map's arrows pick the next step. At a fork, the map peeks in the notebook to choose a road."),
]

RULES = [
 ("replace", "Replace", "The new value wipes out the old one. Most fields work this way.", "schedule", "Draft #1", "Draft #2", "Draft #2", BLUE, BLUE_D),
 ("add",     "Add",     "The new value is added to the old one, like a counter.",          "revisions", "1", "+1", "2", YEL, YEL_D),
 ("append",  "Append",  "New items go on the end of a list. Nothing is erased.",            "auditLog", "[ingest, extract]", "[retrieve]", "[ingest, extract, retrieve]", GRN, GRN_D),
]

TIMELINE = [  # step, what the note changed, highlight
 ("ingest",             "email, term sheet, licensee, rate card added", None),
 ("sanitize_extract",   "request = 6 titles, UK, SVOD, non-exclusive, 36 months", None),
 ("retrieve_rights",    "avails records + executed contract clauses for all 6 titles", None),
 ("rights_route",       "routes = all 6 titles clear", None),
 ("draft_deal  (try 1)","schedule = Draft #1, total $247,800   ·   revisions = 1", "bad"),
 ("validate_deal",      "violations = 5: RATE_CARD_MISMATCH ×2, WINDOW_EXCEEDS_RIGHTS_IN, CITATION_UNSUPPORTED, TOTAL_MISMATCH, so the map loops back", "bad"),
 ("draft_deal  (try 2)","schedule REPLACED by Draft #2, total $310,800   ·   revisions = 2", "good"),
 ("validate_deal",      "violations = none", "good"),
 ("register_deal_state","the clean schedule is locked in on the rights server", None),
 ("route_authority",    "route = auto (fits the studio's approval rules, DP-LMP-2026)", None),
 ("commit_deal",        "receipts += license granted, agreement sent for e-signature", None),
 ("book_revenue",       "receipts += revenue booked", None),
 ("notify_licensee",    "receipts += buyer confirmation sent", None),
 ("finalize",           "auditLog += Slack notice + audit row, then END", None),
]

WHY = [
 ("pause", "Pause for days", "Case 3: Brightwick, Germany, exclusive, 20% off",
  "This deal needs the VP and Business & Legal Affairs. At interrupt() the graph stops and the worker can shut down. "
  "The last photo holds 6 titles at $305,280, Ironbridge removed (conflict), The Orchard Thieves removed (carve-out), "
  "the avails hold, and the suggested counter of $343,440. Days later the answer arrives; the graph loads the photo and "
  "carries on from the gate."),
 ("crash", "Survive a crash", "Case 5: Sablewood, US, 3 titles",
  "The e-signature reply gets lost and the worker crashes right after booking revenue. A new worker loads the latest photo "
  "and sees what's already done. Each outside action also carries a unique ticket number (an idempotency key), so a "
  "repeat is spotted and skipped. Result: exactly 1 grant, 1 agreement, 1 booking, 1 notice."),
 ("lookback", "Look back in time", "Every case",
  "Old photos are never deleted. Open any one to see exactly what the agent knew at that moment, replay the job from "
  "there, or show a lawyer the draft before the checker fixed it."),
]

REMEMBER = [
 ("shelf", "One notebook per job",
  "Each deal gets its own notebook, labeled with a thread ID. About 2,600 requests a year means 2,600 separate notebooks, "
  "each waiting safely in the database."),
 ("private", "The notebook stays home",
  "The AI model, the contract search and the rights database never see the notebook. A step asks them a question and "
  "the answer comes back as a note."),
 ("note", "Steps never scribble",
  "Steps only hand back notes; LangGraph does all the writing. That's why every change is tracked and every photo is exact."),
]

# ------------------------------------------------------------------ drawing
def main():
    img = Image.new("RGB", (W, 12000), CREAM); d = ImageDraw.Draw(img)

    # title + hero
    d.rectangle([0, 0, W, 150], fill=C)
    d.text((M, 26), "What is State?", font=font(58, True), fill="white")
    d.text((M + 2, 100), "The notebook an AI agent carries through every step of a job", font=font(30), fill="white")
    img.paste(fit_art(f"{RAW}/hero.png", W, 907), (0, 150))
    y = 150 + 907 + 40
    y = text_block(d, M, y,
        "In LangGraph, the state is ONE object that holds everything the agent knows about ONE job. Think of it as a notebook. "
        "Every step reads the notebook, every step hands back what it learned, and after every step a photo of the whole "
        "notebook is saved. The examples below follow a Larkmoor Pictures film-licensing deal.",
        font(34), W - 2 * M, gap=10) + 50

    # 1. inside the notebook
    y = heading(d, y, "1", "What's inside the notebook",
                "The state is an object with named fields. You design the fields; here is a simplified version for one license deal.")
    ic = 220; top = y
    paste_icon(img, "notebook", M, y + 10, ic)
    tx = M + ic + 40; tw = W - M - tx
    c1, c2 = 230, 380
    d.rounded_rectangle([tx, y, W - M, y + 60], 18, fill=PUR)
    for x, t in [(tx + 20, "Field"), (tx + 20 + c1, "In plain words"), (tx + 20 + c1 + c2, "Example from a deal")]:
        d.text((x, y + 15), t, font=font(26, True), fill=PUR_D)
    y += 70
    for i, (fld, plain, ex) in enumerate(FIELDS):
        exw = tw - c1 - c2 - 40
        h = max(block_h(d, plain, font(24), c2 - 20, 4), block_h(d, ex, font(23), exw, 4)) + 22
        if i % 2 == 0: d.rectangle([tx, y - 4, W - M, y + h - 4], fill=(246, 240, 252))
        d.text((tx + 20, y + 6), fld, font=mono(23), fill=PUR_D)
        text_block(d, tx + 20 + c1, y + 6, plain, font(24), c2 - 20, gap=4)
        text_block(d, tx + 20 + c1 + c2, y + 7, ex, font(23), exw, fill=MUTED, gap=4)
        y += h
    y = max(y, top + ic + 40) + 50

    # 2. the cycle
    y = heading(d, y, "2", "The 6-step cycle, at every stop on the map",
                "Every node (stop) in the graph goes through the same cycle. Then the next node starts it again.")
    cw = (W - 2 * M - 2 * 60) // 3; ic = 150
    for row in range(2):
        hs = [ic + 30 + 50 + block_h(d, CYCLE[row * 3 + k][2], font(25), cw - 40, 5) + 20 for k in range(3)]
        h = max(hs)
        for k in range(3):
            i = row * 3 + k; key, title, desc = CYCLE[i]
            x = M + k * (cw + 60)
            d.rounded_rectangle([x, y, x + cw, y + h], 28, fill="white", outline=PUR_D if i in (2, 3, 4) else (210, 210, 220), width=4 if i in (2, 3, 4) else 3)
            paste_icon(img, key, x + 20, y + 20, ic)
            d.ellipse([x + ic + 40, y + 30, x + ic + 92, y + 82], fill=C)
            n = str(i + 1); d.text((x + ic + 66 - d.textlength(n, font=font(28, True)) / 2, y + 40), n, font=font(28, True), fill="white")
            text_block(d, x + ic + 40, y + 98, title, font(30, True), cw - ic - 60, gap=4)
            text_block(d, x + 20, y + ic + 40, desc, font(25), cw - 40, gap=5)
            if k < 2: arrow(d, (x + cw + 8, y + h / 2), (x + cw + 52, y + h / 2), INK, 6)
        if row == 0:
            # bend from card 3 down to card 4
            xr = M + 2 * (cw + 60) + cw / 2
            y2 = y + h
            d.line([(xr, y2 + 6), (xr, y2 + 30), (M + cw / 2, y2 + 30)], fill=INK, width=6)
            arrow(d, (M + cw / 2, y2 + 30), (M + cw / 2, y2 + 56), INK, 6)
            y += h + 60
        else:
            y += h
    y += 20
    d.rounded_rectangle([M, y, W - M, y + 70], 20, fill=PUR)
    t = "After step 6, the next stop begins again at step 1, with the updated notebook."
    d.text((W / 2 - d.textlength(t, font=font(28, True)) / 2, y + 19), t, font=font(28, True), fill=PUR_D)
    y += 70 + 60

    # 3. rules
    y = heading(d, y, "3", "Three rules for copying a note in",
                "When you design the notebook, you give each field one rule. LangGraph follows it every time a note arrives.")
    cw = (W - 2 * M - 2 * 30) // 3; ic = 130
    h = 575
    for k, (key, title, desc, fld, before, note, after, fill, edge) in enumerate(RULES):
        x = M + k * (cw + 30)
        d.rounded_rectangle([x, y, x + cw, y + h], 28, fill="white", outline=edge, width=4)
        paste_icon(img, key, x + 20, y + 20, ic)
        d.text((x + ic + 40, y + 38), title, font=font(40, True), fill=edge)
        d.text((x + ic + 40, y + 92), f"field: {fld}", font=mono(21), fill=MUTED)
        yy = text_block(d, x + 24, y + ic + 36, desc, font(25), cw - 48, gap=5) + 16
        for lab, val, bg in [("Before", before, GRY), ("Note", note, YEL), ("After", after, fill)]:
            d.text((x + 24, yy), lab, font=font(22, True), fill=MUTED)
            lines = wrap(d, val, mono(22), cw - 72)
            bh = len(lines) * 30 + 22
            d.rounded_rectangle([x + 24, yy + 30, x + cw - 24, yy + 30 + bh], 14, fill=bg)
            for j, ln in enumerate(lines): d.text((x + 36, yy + 41 + j * 30), ln, font=mono(22), fill=INK)
            yy += 30 + bh + 8
            if lab != "After":
                arrow(d, (x + cw / 2, yy - 4), (x + cw / 2, yy + 14), INK, 4); yy += 14
    y += h + 60

    # 4. timeline
    y = heading(d, y, "4", "Watch the notebook change: case 2",
                "Velvetfen asks for 6 films in the UK, non-exclusive, for 36 months. Each row is one stop and one saved photo.")
    c0, c1 = 90, 330
    d.rounded_rectangle([M, y, W - M, y + 56], 16, fill=PUR)
    for x, t in [(M + 18, "Photo"), (M + c0 + 10, "Stop (node)"), (M + c0 + c1 + 10, "What the note changed")]:
        d.text((x, y + 14), t, font=font(25, True), fill=PUR_D)
    y += 64
    for i, (step, change, hl) in enumerate(TIMELINE):
        cwid = W - 2 * M - c0 - c1 - 30
        h = max(48, block_h(d, change, font(24), cwid, 4) + 22)
        bg = RED if hl == "bad" else GRN if hl == "good" else ("white" if i % 2 else (246, 240, 252))
        d.rounded_rectangle([M, y, W - M, y + h], 12, fill=bg)
        # camera-photo badge
        n = str(i + 1); bx = M + 18
        d.rounded_rectangle([bx, y + 9, bx + 52, y + 39], 8, fill="white", outline=INK, width=2)
        d.text((bx + 26 - d.textlength(n, font=font(20, True)) / 2, y + 12), n, font=font(20, True), fill=INK)
        d.text((M + c0 + 10, y + 12), step, font=mono(22), fill=PUR_D)
        text_block(d, M + c0 + c1 + 10, y + 11, change, font(24), cwid, gap=4)
        y += h + 6
    y += 14
    bw = (W - 2 * M - 30) // 2
    notes = [("The loop: ", "photos 5 to 7. The checker found 5 mistakes, so the map looped back to drafting. "
              "The try counter went up by 1 each time (the Add rule).", RED, RED_D),
             ("Draft #1 is gone, but not lost: ", "the current notebook only has Draft #2 (the Replace rule), "
              "but photo 5 still shows Draft #1 exactly as it was.", GRN, GRN_D)]
    hh = max(block_h(d, a + b, font(25), bw - 50, 5) for a, b, _, _ in notes) + 40
    for k, (a, b, fill, edge) in enumerate(notes):
        x = M + k * (bw + 30)
        d.rounded_rectangle([x, y, x + bw, y + hh], 22, fill=fill, outline=edge, width=3)
        lines = wrap(d, a + b, font(25), bw - 50)
        yy = y + 20
        for j, ln in enumerate(lines):
            if j == 0 and ln.startswith(a.strip()):
                d.text((x + 25, yy), a, font=font(25, True), fill=edge)
                d.text((x + 25 + d.textlength(a, font=font(25, True)), yy), ln[len(a):], font=font(25), fill=INK)
            else:
                d.text((x + 25, yy), ln, font=font(25), fill=INK)
            yy += 30
    y += hh + 60

    # 5. why photos matter
    y = heading(d, y, "5", "Why the photos (checkpoints) matter")
    ic = 200
    for key, title, case, desc in WHY:
        tw = W - 2 * M - ic - 80
        h = max(ic + 40, 30 + 50 + 44 + block_h(d, desc, font(26), tw, 6) + 20)
        d.rounded_rectangle([M, y, W - M, y + h], 28, fill="white", outline=(210, 210, 220), width=3)
        paste_icon(img, key, M + 20, y + 20, ic)
        tx = M + ic + 50
        d.text((tx, y + 24), title, font=font(38, True), fill=INK)
        pill(d, tx, y + 78, case, PUR, PUR_D)
        text_block(d, tx, y + 126, desc, font(26), tw, gap=6)
        y += h + 24
    y += 40

    # 6. remember
    y = heading(d, y, "6", "Three things to remember")
    cw = (W - 2 * M - 60) // 3; ic = 160
    h = max(ic + 40 + 56 + block_h(d, desc, font(25), cw - 48, 5) + 20 for _, _, desc in REMEMBER)
    for k, (key, title, desc) in enumerate(REMEMBER):
        x = M + k * (cw + 30)
        d.rounded_rectangle([x, y, x + cw, y + h], 28, fill="white", outline=PUR_D, width=3)
        paste_icon(img, key, int(x + cw / 2 - ic / 2), y + 20, ic)
        text_block(d, x + 24, y + ic + 34, title, font(32, True), cw - 48, fill=PUR_D, gap=4, center=True)
        text_block(d, x + 24, y + ic + 90, desc, font(25), cw - 48, gap=5)
    y += h + 50

    # summary
    s = ("In one sentence: state is one notebook per job. Each step reads it and hands back a note of what changed; "
         "LangGraph copies the note in and saves a photo, so the agent can pause, crash, or be checked without ever losing its place.")
    sh = block_h(d, s, font(31, True), W - 2 * M - 60, 8) + 50
    d.rounded_rectangle([M, y, W - M, y + sh], 28, fill=C)
    text_block(d, M + 30, y + 26, s, font(31, True), W - 2 * M - 60, fill="white", gap=8)
    y += sh + 30
    y = text_block(d, M, y, "Larkmoor Pictures and its deals are fictitious (portfolio case study; see SPEC.md). Field names are simplified. "
                   "Pictures painted by Krea-2 Turbo (MLX, on-device); words and diagrams drawn in code.",
                   font(21), W - 2 * M, fill=MUTED, gap=6) + 30
    img.crop((0, 0, W, y)).save(OUT, optimize=True)
    print("saved", OUT, W, y)

if __name__ == "__main__":
    main()
