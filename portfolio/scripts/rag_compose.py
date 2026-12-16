"""Compose images/rag/what-is-rag.png (and a smaller .jpg for the step pages) from Krea art (no text) + words and the
LangGraph flowchart drawn in code, because Krea can't draw readable text.
Run: ~/mflux-venv/bin/python scripts/rag_compose.py   (from portfolio/)
"""
from PIL import Image, ImageDraw
import sys; sys.path.insert(0, "scripts")
from kids_compose import (font, wrap, text_block, block_h, fit_art, arrow, box, diamond, CREAM, INK, MUTED,
                          BLUE, BLUE_D, YEL, YEL_D, PUR, PUR_D, GRN, GRN_D, RED, RED_D, GRY, GRY_D)

W = 1600; C = (24, 130, 120); C_LIGHT = (214, 242, 238)

def circle_icon(name, size):
    im = fit_art(f"images/rag/raw/{name}.png", size, size)
    mask = Image.new("L", (size, size), 0); ImageDraw.Draw(mask).ellipse([0, 0, size, size], fill=255)
    out = Image.new("RGBA", (size, size)); out.paste(im, (0, 0), mask); return out

def card(img, d, x, y, w, name, step, title, term, text, color, light):
    ic = 150
    probe = block_h(d, text, font(25), w - 40, 5)
    h = 20 + ic + 14 + 36 + 34 + probe + 24
    d.rounded_rectangle([x, y, x + w, y + h], 26, fill="white", outline=color, width=4)
    img.paste(circle_icon(name, ic), (x + (w - ic) // 2, y + 20), circle_icon(name, ic))
    d.ellipse([x + 14, y + 14, x + 62, y + 62], fill=color)
    f = font(28, True); d.text((x + 38 - d.textlength(step, font=f) / 2, y + 22), step, font=f, fill="white")
    ty = y + 20 + ic + 14
    f = font(32, True); d.text((x + (w - d.textlength(title, font=f)) / 2, ty), title, font=f, fill=INK); ty += 40
    f = font(22, True); d.text((x + (w - d.textlength(term, font=f)) / 2, ty), term, font=f, fill=color); ty += 34
    text_block(d, x + 20, ty, text, font(25), w - 40, gap=5, center=True)
    return h

def row(img, d, y, cards, color, light):
    n = len(cards); gap = 24; w = (W - 120 - gap * (n - 1)) // n; hs = []
    for i, c in enumerate(cards): hs.append(card(img, d, 60 + i * (w + gap), y, w, *c, color, light))
    return y + max(hs)

def label(d, x, y, text, color, center=True):
    f = font(23, True); tw = d.textlength(text, font=f)
    x0 = x - tw / 2 if center else x
    d.rounded_rectangle([x0 - 10, y - 4, x0 + tw + 10, y + 30], 12, fill="white", outline=color, width=2)
    d.text((x0, y), text, font=f, fill=color)

def build():
    img = Image.new("RGB", (W, 4200), CREAM); d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 150], fill=C)
    d.text((60, 26), "What is RAG?", font=font(58, True), fill="white")
    d.text((62, 98), "Retrieval-Augmented Generation: look it up first, then answer only from what you found.", font=font(30), fill="white")
    img.paste(fit_art("images/rag/raw/hero.png", W, 640), (0, 150))
    y = 150 + 640 + 40
    d.text((60, y), "Why it exists", font=font(46, True), fill=C); y += 66
    y = text_block(d, 60, y, "A language model only knows what it was trained on. It has never read your contracts, your patient charts or this morning's "
        "runbook, and it can't hold a whole company in its head. Ask anyway and it guesses, fluently. RAG fixes this in one move: "
        "find the few passages that matter, put them in front of the model, and make it answer from those, naming where each claim came from.", font(32), W - 120, gap=10) + 34

    # ---- two phases
    d.rounded_rectangle([60, y, W - 60, y + 64], 18, fill=BLUE); d.text((84, y + 12), "Phase 1: Before any question (run once, then on every document change)", font=font(32, True), fill=BLUE_D); y += 84
    y = row(img, d, y, [
        ("chunk", "1", "Chunk", "split the documents", "Cut each document into passages small enough to find, whole enough to make sense. Keep the date, author and source on each one.", ),
        ("embed", "2", "Embed", "turn meaning into numbers", "A model turns each passage into a list of numbers. Passages that mean similar things end up close together.", ),
        ("store", "3", "Index", "store it searchable", "Keep the passages, their numbers and their labels (who may see them) in a database you can search fast.", ),
    ], BLUE_D, BLUE) + 30

    # the wall
    d.rounded_rectangle([60, y, W - 60, y + 150], 24, fill=YEL, outline=YEL_D, width=4)
    img.paste(circle_icon("wall", 110), (84, y + 20), circle_icon("wall", 110))
    d.text((222, y + 18), "The rule that matters most: filter first, search second", font=font(34, True), fill=INK)
    text_block(d, 222, y + 66, "Decide who may see what before anything is ranked, in code the model can't switch off. Otherwise one customer's passage "
               "can turn up in another's answer.", font(26), W - 320, gap=5)
    y += 150 + 36

    d.rounded_rectangle([60, y, W - 60, y + 64], 18, fill=GRN); d.text((84, y + 12), "Phase 2: For every question (this is what a LangGraph node does)", font=font(32, True), fill=GRN_D); y += 84
    y = row(img, d, y, [
        ("retrieve", "4", "Retrieve", "find the passages", "Search by exact words (keyword), by meaning (embeddings), or both. Keep the top few and drop weak ones."),
        ("augment", "5", "Augment", "put them in the prompt", "Paste the passages into the prompt next to the question, within a size budget, with each one's ID."),
        ("generate", "6", "Generate", "answer from them", "The model writes an answer using only those passages, and says which passage supports each claim."),
        ("cite", "7", "Check", "prove the sources are real", "Code checks every cited ID was actually retrieved. A made-up source fails here, not in front of a user."),
    ], GRN_D, GRN) + 46

    # ---- the graph
    d.text((60, y), "In LangGraph, RAG is just nodes and edges", font=font(46, True), fill=C); y += 64
    y = text_block(d, 60, y, "Retrieval is one node. The interesting part is what you wire around it: a node that grades what came back, "
                   "a loop that rewrites the question and tries again (with a cap), and an honest way out when nothing is found.", font(30), W - 120, gap=9) + 24
    top = y; cy = top + 270
    d.rounded_rectangle([60, top, W - 60, top + 560], 28, fill="white", outline=GRY_D, width=3)
    bh = 76
    def node(x, yc, w, text, fill, edge):
        d.rounded_rectangle([x, yc - bh // 2, x + w, yc + bh // 2], 18, fill=fill, outline=edge, width=4)
        f = font(28, True); d.text((x + (w - d.textlength(text, font=f)) / 2, yc - 16), text, font=f, fill=INK)
    # START dot
    d.ellipse([88, cy - 22, 132, cy + 22], fill=INK); f = font(18, True); d.text((110 - d.textlength("START", font=f) / 2, cy + 28), "START", font=f, fill=MUTED)
    node(180, cy, 230, "retrieve", BLUE, BLUE_D); arrow(d, (132, cy), (178, cy), INK, 5)
    arrow(d, (410, cy), (500, cy), INK, 5)
    dx = 640; diamond(d, dx, cy - 95, 280, 190, "grade: good enough?", font(25, True)) if False else None
    d.polygon([(dx, cy - 100), (dx + 150, cy), (dx, cy + 100), (dx - 150, cy)], fill=YEL, outline=YEL_D); d.line([(dx, cy - 100), (dx + 150, cy), (dx, cy + 100), (dx - 150, cy), (dx, cy - 100)], fill=YEL_D, width=5)
    f = font(28, True); d.text((dx - d.textlength("grade", font=f) / 2, cy - 30), "grade", font=f, fill=INK)
    f = font(21); d.text((dx - d.textlength("good enough?", font=f) / 2, cy + 6), "good enough?", font=f, fill=INK)
    # good path
    arrow(d, (dx + 150, cy), (880, cy), GRN_D, 6); label(d, (dx + 150 + 880) / 2 + 0, cy - 50, "good", GRN_D)
    node(884, cy, 260, "write_answer", GRN, GRN_D); arrow(d, (1144, cy), (1204, cy), INK, 5)
    node(1208, cy, 290, "check_citations", GRN, GRN_D)
    d.ellipse([1520, cy - 20, 1560, cy + 20], fill=INK); arrow(d, (1498, cy), (1518, cy), INK, 5)
    f = font(18, True); d.text((1540 - d.textlength("END", font=f) / 2, cy + 26), "END", font=f, fill=MUTED)
    # weak, tries left -> rewrite -> retrieve
    ry = cy + 190
    arrow(d, (dx, cy + 100), (dx, ry - bh // 2 - 2), PUR_D, 6); label(d, dx + 6, cy + 112, "weak, tries left", PUR_D, center=False)
    node(dx - 130, ry, 260, "rewrite", PUR, PUR_D)
    d.line([(dx - 130, ry), (295, ry)], fill=PUR_D, width=6); arrow(d, (295, ry), (295, cy + bh // 2 + 2), PUR_D, 6)
    label(d, 180, ry + 40, "then search again", PUR_D, center=False)
    f = font(22, True); d.text((dx - 130 + 14, ry + 48), "counts toward the cap: 2 rewrites at most", font=font(21), fill=PUR_D)
    # weak, out of tries -> abstain
    ay = cy - 190
    arrow(d, (dx, cy - 100), (dx, ay + bh // 2 + 2), RED_D, 6); label(d, dx + 6, cy - 150, "weak, out of tries", RED_D, center=False)
    node(dx - 130, ay, 260, "abstain", RED, RED_D)
    d.line([(dx + 130, ay), (1520, ay)], fill=RED_D, width=6); arrow(d, (1540, ay), (1540, cy - 22), RED_D, 6)
    d.line([(1520, ay), (1540, ay)], fill=RED_D, width=6)
    f = font(22); d.text((dx + 150, ay - 44), "\"I couldn't find that.\" Saying so is a correct answer.", font=f, fill=RED_D)
    y = top + 560 + 46

    # ---- what interviewers probe
    d.text((60, y), "Four things worth being able to say out loud", font=font(46, True), fill=C); y += 70
    items = [
        ("Chunking", "How big, and split where? By section beats by character count. Too big and the answer is buried; too small and it loses its meaning."),
        ("Keyword vs meaning", "Keyword search (BM25) is exact and great for codes and names. Embeddings find paraphrases. Hybrid search combines both, and still needs measuring."),
        ("Filter first", "Access control belongs in the search, enforced by code. A prompt that says \"don't show other patients\" is not a control."),
        ("Measure retrieval alone", "Score whether the right passage came back before judging the answer. Most bad answers are bad retrieval, not a bad model."),
    ]
    cw = (W - 120 - 30) // 2
    for i, (t, s) in enumerate(items):
        x = 60 + (i % 2) * (cw + 30); yy = y + (i // 2) * 200
        d.rounded_rectangle([x, yy, x + cw, yy + 176], 24, fill="white", outline=C, width=4)
        d.text((x + 24, yy + 16), t, font=font(32, True), fill=C)
        text_block(d, x + 24, yy + 64, s, font(26), cw - 48, gap=5)
    y += 2 * 200 + 20
    d.text((60, y), "Fictitious portfolio. Pictures painted by Krea-2 Turbo (MLX, on-device); words and the diagram drawn in code.", font=font(22), fill=MUTED)
    y += 60
    img = img.crop((0, 0, W, y)); return img

if __name__ == "__main__":
    img = build()
    img.save("images/rag/what-is-rag.png", optimize=True)
    img.resize((1200, int(img.height * 1200 / W)), Image.LANCZOS).save("images/rag/what-is-rag.jpg", quality=84, optimize=True)
    print("done", img.size)
