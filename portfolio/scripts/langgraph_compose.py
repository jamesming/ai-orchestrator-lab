"""Compose images/langgraph/what-is-langgraph.png from Krea art (no text) + words/diagram drawn in code.
Run: ~/mflux-venv/bin/python scripts/langgraph_compose.py   (from portfolio/)
"""
import math
from PIL import Image, ImageDraw
import sys; sys.path.insert(0, "scripts")
from kids_compose import font, wrap, text_block, block_h, fit_art, arrow, CREAM, INK, MUTED

W = 1600; C = (52, 110, 190)
CARDS = [
 ("map", "The map", "Graph", "The whole plan, drawn as stops and paths. The robot follows it from START to END."),
 ("node", "Stops", "Node", "Each stop does one small job, like \"read the email\" or \"check the math.\""),
 ("edge", "Paths", "Edge", "Arrows that say which stop comes next."),
 ("state", "The backpack", "State", "Everything the robot has found out so far rides along in its backpack, from stop to stop."),
 ("fork", "Forks in the road", "Conditional edge", "The robot looks in its backpack and picks a road: small job, or big job?"),
 ("loop", "Try again", "Cycle (loop)", "If the checker finds a mistake, the path loops back. You set a limit, like 3 tries."),
 ("checkpoint", "The bookmark", "Checkpointer", "After every stop, the backpack is saved. A crash never means starting over."),
 ("interrupt", "Ask a grown-up", "interrupt()", "The robot pauses and waits, even for days, until a person says yes or no."),
]

def circle_icon(path, size):
    im = fit_art(path, size, size)
    mask = Image.new("L", (size, size), 0); ImageDraw.Draw(mask).ellipse([0, 0, size, size], fill=255)
    out = Image.new("RGBA", (size, size)); out.paste(im, (0, 0), mask); return out

def dot(d, x, y, r, fill, label=None):
    d.ellipse([x - r, y - r, x + r, y + r], fill=fill, outline=INK, width=3)
    if label:
        f = font(20, True); d.text((x - d.textlength(label, font=f) / 2, y - 11), label, font=f, fill="white")

def main():
    H = 4200
    img = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 150], fill=C)
    d.text((60, 26), "What is LangGraph?", font=font(58, True), fill="white")
    d.text((62, 100), "A map that helps an AI robot do big jobs, step by step", font=font(30), fill="white")
    img.paste(fit_art("images/langgraph/raw/hero.png", W, 907), (0, 150))
    y = 150 + 907 + 40
    y = text_block(d, 60, y, "LangGraph is a free toolkit for building AI helpers that do jobs with many steps. Instead of giving the robot "
                   "one giant instruction and hoping, you draw it a map: stops, paths, forks, loops, and places where it must wait for a person.",
                   font(34), W - 120, gap=10) + 30

    # chain vs graph
    bw = (W - 150) // 2
    for i, (title, sub) in enumerate([("A chain", "One straight line. No choices, no second tries."),
                                      ("A graph", "Can split, loop back to fix mistakes, and pause for a grown-up.")]):
        x = 60 + i * (bw + 30)
        d.rounded_rectangle([x, y, x + bw, y + 380], 28, fill="white", outline=C, width=4)
        d.text((x + 30, y + 22), title, font=font(40, True), fill=C)
        text_block(d, x + 30, y + 76, sub, font(26), bw - 60, fill=MUTED, gap=6)
        cy = y + 245
        if i == 0:
            xs = [x + 80 + k * (bw - 160) / 3 for k in range(4)]
            for k in range(3): arrow(d, (xs[k] + 30, cy), (xs[k + 1] - 32, cy), INK, 5)
            for k, xx in enumerate(xs): dot(d, xx, cy, 28, C)
        else:
            s = (x + 70, cy); a = (x + 210, cy); b = (x + 350, cy - 55); e = (x + 350, cy + 55); z = (x + bw - 80, cy)
            arrow(d, (s[0] + 30, s[1]), (a[0] - 32, a[1]), INK, 5)
            arrow(d, (a[0] + 26, a[1] - 14), (b[0] - 30, b[1] + 8), INK, 5)
            arrow(d, (a[0] + 26, a[1] + 14), (e[0] - 30, e[1] - 8), INK, 5)
            arrow(d, (b[0] + 30, b[1]), (z[0] - 34, z[1] - 16), INK, 5)
            # loop back from e to a
            d.arc([a[0] - 10, e[1] - 30, e[0] + 10, e[1] + 70], 20, 160, fill=(120, 80, 200), width=5)
            arrow(d, (a[0] + 18, e[1] + 46), (a[0] + 4, a[1] + 30), (120, 80, 200), 5)
            # pause sign between e and z
            p = (x + 500, cy + 55)
            arrow(d, (e[0] + 30, e[1]), (p[0] - 34, p[1]), INK, 5)
            arrow(d, (p[0] + 30, p[1] - 10), (z[0] - 30, z[1] + 18), INK, 5)
            pts = [(p[0] + 30 * math.cos(math.radians(22.5 + 45 * k)), p[1] + 30 * math.sin(math.radians(22.5 + 45 * k))) for k in range(8)]
            d.polygon(pts, fill=(210, 60, 50))
            dot(d, *s, 28, C); dot(d, *a, 28, C); dot(d, *b, 28, (40, 150, 80)); dot(d, *e, 28, (200, 150, 20)); dot(d, *z, 30, INK)
    y += 380 + 60

    d.text((60, y), "The 8 big ideas", font=font(48, True), fill=C); y += 80
    cw = (W - 150) // 2; ic = 170
    rows = []
    for i in range(0, 8, 2):
        h = max(max(ic + 40, 64 + 40 + block_h(d, CARDS[j][3], font(27), cw - ic - 80, 6) + 30) for j in (i, i + 1))
        rows.append(h)
    for r, h in enumerate(rows):
        for k in range(2):
            key, kid, real, desc = CARDS[r * 2 + k]
            x = 60 + k * (cw + 30)
            d.rounded_rectangle([x, y, x + cw, y + h], 28, fill="white", outline=(210, 210, 220), width=3)
            img.paste(circle_icon(f"images/langgraph/raw/{key}.png", ic), (x + 20, y + 20), circle_icon(f"images/langgraph/raw/{key}.png", ic))
            n = str(r * 2 + k + 1); tx = x + ic + 45
            d.text((tx, y + 22), f"{n}. {kid}", font=font(36, True), fill=INK)
            tf = font(22, True); tw = d.textlength(real, font=tf)
            d.rounded_rectangle([tx, y + 72, tx + tw + 24, y + 106], 14, fill=(230, 238, 250))
            d.text((tx + 12, y + 77), real, font=tf, fill=C)
            text_block(d, tx, y + 122, desc, font(27), cw - ic - 80, gap=6)
        y += h + 30

    y += 10
    d.rounded_rectangle([60, y, W - 60, y + 150], 28, fill=(230, 238, 250))
    text_block(d, 90, y + 26, "In one sentence: LangGraph turns a big, risky job into a map of small steps the robot can check, retry, "
               "pause, and pick back up after a crash, so it never loses its place.", font(30, True), W - 180, fill=INK, gap=8)
    y += 190
    y = text_block(d, 60, y, "LangGraph is open source from the LangChain team, for Python and JavaScript/TypeScript. "
           "Pictures painted by Krea-2 Turbo (MLX, on-device); words and diagrams drawn in code.", font(21), W - 120, fill=MUTED, gap=6) + 30
    img.crop((0, 0, W, y)).save("images/langgraph/what-is-langgraph.png", optimize=True)
    print("saved", W, y)

if __name__ == "__main__":
    main()
