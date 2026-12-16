"""Compose langchain/what-is-langchain.png from Krea art (no text) + words/diagram drawn in code.
Run: ~/mflux-venv/bin/python scripts/langchain_compose.py   (from portfolio/)
"""
from PIL import Image, ImageDraw
import sys; sys.path.insert(0, "scripts")
from kids_compose import font, text_block, block_h, fit_art, arrow, CREAM, INK, MUTED

W = 1600; C = (46, 140, 120); PURPLE = (120, 80, 200)
CARDS = [
 ("messages", "Chat messages", "Model + messages", "Talk to the AI by sending a list of messages. It answers with one more message. It forgets everything unless you resend the list."),
 ("prompts", "Fill-in-the-blank", "Prompt template + parser", "A template fills in the blanks. A parser tidies the answer into plain text."),
 ("structured", "Neat drawers", "Structured output", "Ask for an answer in a fixed shape, like territory, media, yes/no, so code can use it."),
 ("tools", "The toolbox", "Tools", "The AI can only ASK for a tool. Your code runs it and hands back the result."),
 ("retriever", "The librarian", "Retriever", "Finds the pages of the contract that are closest to your question."),
 ("chain", "Pipes", "Chain (LCEL)", "Snap pieces together: prompt, model, parser. Great for a straight line, but no forks or retries."),
]

def circle_icon(path, size):
    im = fit_art(path, size, size)
    mask = Image.new("L", (size, size), 0); ImageDraw.Draw(mask).ellipse([0, 0, size, size], fill=255)
    out = Image.new("RGBA", (size, size)); out.paste(im, (0, 0), mask); return out

def pill(d, x, y, w, label, fill, fg="white", h=54):
    d.rounded_rectangle([x, y, x + w, y + h], 18, fill=fill)
    f = font(24, True); d.text((x + (w - d.textlength(label, font=f)) / 2, y + 13), label, font=f, fill=fg)

def main():
    H = 4000
    img = Image.new("RGB", (W, H), CREAM); d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 150], fill=C)
    d.text((60, 26), "LangChain first, then LangGraph", font=font(58, True), fill="white")
    d.text((62, 100), "The building blocks every AI graph is made of", font=font(30), fill="white")
    img.paste(fit_art("langchain/raw/hero.png", W, 907), (0, 150))
    y = 150 + 907 + 40
    y = text_block(d, 60, y, "LangGraph decides WHAT RUNS NEXT. LangChain supplies THE THINGS THAT RUN. Learn the small blocks first and "
                   "every graph you read will make sense.", font(34), W - 120, gap=10) + 30

    # two-layer diagram
    d.rounded_rectangle([60, y, W - 60, y + 330], 28, fill="white", outline=C, width=4)
    d.text((90, y + 20), "How they fit together", font=font(38, True), fill=C)
    gx, gy = 90, y + 90
    d.rounded_rectangle([gx, gy, W - 90, gy + 210], 22, fill=(236, 230, 250), outline=PURPLE, width=3)
    d.text((gx + 20, gy + 12), "LangGraph: the map (steps, forks, loops, pauses)", font=font(26, True), fill=PURPLE)
    labels = ["Model", "Prompt", "Parser", "Tools", "Retriever"]
    bw = (W - 180 - 40 - 4 * 16) // 5
    for i, lab in enumerate(labels):
        bx = gx + 20 + i * (bw + 16)
        pill(d, bx, gy + 100, bw, lab, C, h=70)
    d.text((gx + 20, gy + 66), "LangChain pieces that live inside the stops:", font=font(22), fill=MUTED)
    y += 330 + 50

    d.text((60, y), "The 6 building blocks", font=font(48, True), fill=C); y += 80
    cw = (W - 150) // 2; ic = 170
    rows = []
    for i in range(0, 6, 2):
        h = max(max(ic + 40, 64 + 40 + block_h(d, CARDS[j][3], font(27), cw - ic - 80, 6) + 30) for j in (i, i + 1))
        rows.append(h)
    for r, h in enumerate(rows):
        for k in range(2):
            key, kid, real, desc = CARDS[r * 2 + k]
            x = 60 + k * (cw + 30)
            d.rounded_rectangle([x, y, x + cw, y + h], 28, fill="white", outline=(210, 210, 220), width=3)
            ic_img = circle_icon(f"langchain/raw/{key}.png", ic)
            img.paste(ic_img, (x + 20, y + 20), ic_img)
            tx = x + ic + 45
            d.text((tx, y + 22), f"{r * 2 + k + 1}. {kid}", font=font(36, True), fill=INK)
            tf = font(22, True); tw = d.textlength(real, font=tf)
            d.rounded_rectangle([tx, y + 72, tx + tw + 24, y + 106], 14, fill=(224, 244, 238))
            d.text((tx + 12, y + 77), real, font=tf, fill=C)
            text_block(d, tx, y + 122, desc, font(27), cw - ic - 80, gap=6)
        y += h + 30

    # step 7: bridge
    y += 10
    d.rounded_rectangle([60, y, W - 60, y + 240], 28, fill=(236, 230, 250), outline=PURPLE, width=3)
    bi = circle_icon("langchain/raw/bridge.png", 180); img.paste(bi, (90, y + 30), bi)
    d.text((350, y + 28), "7. The bridge", font=font(40, True), fill=PURPLE)
    text_block(d, 350, y + 86, "Do the same job twice: once as a chain, once as a graph stop. For one step the graph adds nothing. "
               "Then you add a fork, a retry or a pause, and only the graph can do that.", font(28), W - 460, gap=8)
    y += 280

    d.text((60, y), "Your path", font=font(48, True), fill=C); y += 80
    steps = [("1", "Read lessons 1-7", "TypeScript first, Python to cross-check"), ("2", "Run each one", "Compare with the Expect box"),
             ("3", "Try the exercise", "Break it on purpose, read the error"), ("4", "Go to LangGraph", "Larkmoor, step by step")]
    sw = (W - 120 - 3 * 20) // 4
    for i, (n, t, s) in enumerate(steps):
        x = 60 + i * (sw + 20)
        d.rounded_rectangle([x, y, x + sw, y + 220], 24, fill="white", outline=C, width=3)
        d.ellipse([x + 20, y + 20, x + 76, y + 76], fill=C); d.text((x + 41, y + 28), n, font=font(34, True), fill="white")
        text_block(d, x + 20, y + 92, t, font(28, True), sw - 40, gap=4)
        text_block(d, x + 20, y + 142, s, font(21), sw - 40, fill=MUTED, gap=4)
        if i < 3: arrow(d, (x + sw + 2, y + 110), (x + sw + 18, y + 110), INK, 4)
    y += 260

    d.rounded_rectangle([60, y, W - 60, y + 150], 28, fill=(224, 244, 238))
    text_block(d, 90, y + 26, "In one sentence: LangChain gives you the parts, LangGraph connects them into a map, "
               "so learn the parts first and the map is easy to read.", font(30, True), W - 180, fill=INK, gap=8)
    y += 190
    y = text_block(d, 60, y, "Lessons: portfolio/langchain/LEARN-LANGCHAIN.md. Pictures painted by Krea-2 Turbo (MLX, on-device); "
           "words and diagrams drawn in code.", font(21), W - 120, fill=MUTED, gap=6) + 30
    img.crop((0, 0, W, y)).save("langchain/what-is-langchain.png", optimize=True)
    print("saved", W, y)

if __name__ == "__main__":
    main()
