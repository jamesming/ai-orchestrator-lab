// The three sections of the right-hand panel: where the file lives, what it uses, and the file itself.
import { Fragment, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import type { Company } from "./company";
import { paint } from "./graph-view";

type SectionProps = { id: string; title: string; open: boolean; onToggle?: () => void; big: boolean; onBig: () => void; extra?: ReactNode; style?: CSSProperties; children: ReactNode };

/** Expanding only changes a class (like the panels), so the code inside keeps its scroll place. */
const Section = ({ id, title, open, onToggle, big, onBig, extra, style, children }: SectionProps) => (
  <div className={`sect ${id}${open ? "" : " shut"}${big ? " full" : ""}`} style={open && !big ? style : undefined}>
    <div className="barrow">
      {onToggle ? <button className="bar" onClick={onToggle} aria-expanded={open}>{open ? "▾" : "▸"} {title}</button> : <div className="bar">{title}</div>}
      {open && extra}
      {open && <button className="size" title={big ? "Shrink (Esc)" : "Expand"} onClick={onBig}>{big ? "⤡ Shrink" : "⤢"}</button>}
    </div>
    {open && children}
  </div>
);

/** A code listing that opens scrolled to its first marked line. */
const Code = ({ code, marked, className }: { code: string; marked: (lines: string[]) => Set<number>; className: string }) => {
  const box = useRef<HTMLPreElement>(null);
  const lines = code.split("\n");
  const on = marked(lines);
  const first = on.size ? Math.min(...on) : 0;
  useEffect(() => {
    const row = box.current?.children[first] as HTMLElement | undefined;
    if (box.current) box.current.scrollTop = row && first ? row.offsetTop - 30 : 0;
  }, [code, first]);
  return (
    <pre ref={box}>
      {lines.map((line, i) => <div key={i} className={on.has(i) ? className : ""}>{line ? paint(line) : " "}</div>)}
    </pre>
  );
};

type Dir = { [name: string]: Dir | string };
const treeOf = (paths: string[]) => {
  const root: Dir = {};
  for (const path of paths) {
    const parts = path.split("/");
    let dir = root;
    for (const part of parts.slice(0, -1)) dir = (dir[part] ??= {}) as Dir;
    dir[parts.at(-1)!] = path;
  }
  return root;
};

/** Folders first, drawn with the usual connecting lines. */
const rows = (dir: Dir, indent: string): { text: string; name: string; path?: string }[] => {
  const names = Object.keys(dir).sort((a, b) => Number(typeof dir[a] === "string") - Number(typeof dir[b] === "string") || a.localeCompare(b));
  return names.flatMap((name, i) => {
    const last = i === names.length - 1;
    const child = dir[name];
    const text = indent + (last ? "└── " : "├── ");
    return typeof child === "string"
      ? [{ text, name, path: child }]
      : [{ text, name: `${name}/` }, ...rows(child, indent + (last ? "    " : "│   "))];
  });
};

const Tree = ({ company, current, shown, used, onPick }: { company: Company; current?: string; shown?: string; used: Set<string>; onPick: (path: string) => void }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>(".current");
    if (box.current && row) box.current.scrollTop = row.offsetTop - box.current.clientHeight / 2;
  }, [current]);
  return (
    <div className="tree" ref={box}>
      <div>ai-orchestrator-lab/</div>
      {rows(treeOf(Object.keys(company.files)), "").map((r, i) => (
        <div key={i} className={`${r.path === current && current ? "current" : r.path && used.has(r.path) ? "used" : ""}${r.path ? " file" : ""}${r.path && r.path === shown ? " shown" : ""}`}
          title={r.path ? `Show ${r.path}` : undefined} onClick={r.path ? () => onPick(r.path!) : undefined}>
          <span className="lines">{r.text}</span><span className="name">{r.name}</span>
          {r.path === current && current ? "  ← you are here" : ""}
          {r.path && r.path === shown && r.path !== current ? "  ← showing" : ""}
        </div>
      ))}
    </div>
  );
};

const IDS = ["where", "uses", "main"] as const;
type Part = (typeof IDS)[number];
type Sizes = Record<Part, number>;
const SMALLEST = 56; // a title bar and a couple of lines

/** The bar between two open sections. Dragging it moves height from one to the other. */
const Handle = ({ above, below, onSizes }: { above: Part; below: Part; onSizes: (sizes?: Sizes) => void }) => {
  const start = useRef<{ y: number; sizes: Sizes }>(undefined);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.parentElement!;
    // Pin every section at the height it has now, so only the two neighbors move.
    const sizes = Object.fromEntries(IDS.map((id) => [id, box.querySelector(`.sect.${id}`)!.getBoundingClientRect().height])) as Sizes;
    start.current = { y: e.clientY, sizes };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const move = (e: PointerEvent) => {
    if (!start.current) return;
    const { y, sizes } = start.current;
    const total = sizes[above] + sizes[below];
    const top = Math.max(SMALLEST, Math.min(total - SMALLEST, sizes[above] + e.clientY - y));
    onSizes({ ...sizes, [above]: top, [below]: total - top });
  };
  const stop = () => (start.current = undefined);
  return (
    <div className="handle" role="separator" aria-orientation="horizontal" title="Drag to resize. Double-click to reset."
      onPointerDown={down} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onDoubleClick={() => onSizes(undefined)} />
  );
};

export const ScriptPanel = ({ company, node, hidden }: { company: Company; node: string; hidden?: boolean }) => {
  const script = company.scripts[node];
  const [tree, setTree] = useState(true);
  const [uses, setUses] = useState(true);
  const [chosen, setChosen] = useState<string>();
  const [sizes, setSizes] = useState<Sizes>(); // undefined until a handle is dragged
  const [picked, setPicked] = useState<string>(); // a file clicked in the tree; the next step goes back to its own script
  useEffect(() => setPicked(undefined), [node]);
  const [big, setBig] = useState<Part | null>(null); // the section filling the window
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBig(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const bigProps = (id: Part) => ({ big: big === id, onBig: () => setBig(big === id ? null : id) });
  const list = script?.uses ?? [];
  // Keep the chosen file while the next script also uses it.
  const used = list.find((u) => u.path === chosen) ?? list.find((u) => !u.path.endsWith("/state.ts")) ?? list[0];
  const short = (path: string) => path.replace(/^src\/\w+\//, "");

  const defines = (lines: string[]) => {
    const found = new Set<number>();
    lines.forEach((l, i) => {
      if (used?.names.some((n) => new RegExp(`^export (async )?(function|const|type|class) ${n}\\b`).test(l))) found.add(i);
    });
    return found;
  };
  const ownFunction = (lines: string[]) => {
    // A node is usually `function name(`; a short one can be `export const name = () => ...;` on one line.
    const from = lines.findIndex((l) => new RegExp(`function ${script.fn}\\(|const ${script.fn} =`).test(l));
    const oneLine = from >= 0 && /=>.*;\s*$/.test(lines[from]);
    const to = oneLine ? from : lines.findIndex((l, i) => i >= from && l === "}");
    return new Set(from < 0 ? [] : Array.from({ length: to - from + 1 }, (_, i) => from + i));
  };

  // The heights are shares of the panel, so they still fit when the window or the panel changes size.
  const sized = (id: Part): CSSProperties | undefined => sizes && { flex: `${sizes[id]} 1 0px`, maxHeight: "none" };
  const open: Record<Part, boolean> = { where: tree, uses, main: true };
  const handleBefore = (id: Part) => {
    const above = IDS.slice(0, IDS.indexOf(id)).filter((p) => open[p]).at(-1);
    return above && open[id] ? <Handle above={above} below={id} onSizes={setSizes} /> : <Fragment />;
  };

  return (
    <div className="sections" style={hidden ? { display: "none" } : undefined}>
      <Section id="where" title="Where it lives" style={sized("where")} {...bigProps("where")} open={tree} onToggle={() => setTree(!tree)}>
        <Tree company={company} current={script?.file} shown={picked} used={new Set(list.map((u) => u.path))} onPick={(p) => setPicked(p === script?.file ? undefined : p)} />
      </Section>
      {handleBefore("uses")}
      <Section id="uses" style={sized("uses")} {...bigProps("uses")} title={`Scripts it uses (${list.length})`} open={uses} onToggle={() => setUses(!uses)}>
        {used ? (
          <>
            <div className="tabs">
              {list.map((u) => <button key={u.path} className={u === used ? "on" : ""} onClick={() => setChosen(u.path)}>{short(u.path)}</button>)}
            </div>
            <div className="takes">takes: {used.names.join(", ")}</div>
            <Code code={company.files[used.path]} marked={defines} className="def" />
          </>
        ) : <p className="none">No other scripts of yours.</p>}
      </Section>
      {handleBefore("main")}
      <Section id="main" title={picked ? picked : "The script"} style={sized("main")} {...bigProps("main")} open
        extra={picked && <button className="size" onClick={() => setPicked(undefined)}>← This step's script</button>}>
        {picked ? <Code code={company.files[picked]} marked={() => new Set()} className="fn" />
          : script ? <Code code={company.files[script.file]} marked={ownFunction} className="fn" />
          : <p className="none">Built into LangGraph, so there's no script.</p>}
      </Section>
    </div>
  );
};
