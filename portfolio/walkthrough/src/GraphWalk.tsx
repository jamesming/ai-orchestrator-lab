// The video layout of the graph walkthrough. The drawing itself is in graph-view.tsx.
import { useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import type { Company } from "./company";
import { CodeLines, Diagram, routerFor } from "./graph-view";
import { C, MONO } from "./theme";

export const framesFor = (c: Company) => c.path.reduce((n, s) => n + s.frames, 0);

export const GraphWalk = ({ company: c }: { company: Company }) => {
  const frame = useCurrentFrame();
  let index = 0;
  for (let end = c.path[0].frames; frame >= end && index < c.path.length - 1; ) end += c.path[++index].frames;
  const router = routerFor(c, index);
  const [handle] = useState(() => delayRender("mermaid"));
  const [drawn] = useState(() => () => continueRender(handle));
  // Longer graphs need smaller type to fit the same panel.
  const rows = c.graph.code.split("\n").length;
  const [size, leading] = rows > 48 ? [14, 17] : [16, 21];
  return (
    <AbsoluteFill style={{ background: C.bg, color: C.text, fontFamily: "Helvetica, Arial, sans-serif" }}>
      <div style={{ position: "absolute", left: 24, top: 24, fontSize: 22, color: C.dim }}>{c.brand}</div>
      <div style={{ position: "absolute", left: 20, top: 60, width: 730, height: 820 }}>
        <Diagram company={c} index={index} onDrawn={drawn} />
      </div>
      <div style={{ position: "absolute", left: 20, top: 885, width: 730, height: 175 }}>
        <div style={{ fontSize: 25, fontWeight: 700, lineHeight: 1.3 }}>{c.path[index].say}</div>
        {router ? <div style={{ marginTop: 10, font: `${router.split("\n").length > 4 ? "12px/15px" : "14px/19px"} ${MONO}`, whiteSpace: "pre-wrap", color: C.blue }}>{router}</div> : null}
      </div>
      <div style={{ position: "absolute", left: 770, top: 20, width: 1130, height: 1040, background: C.card, border: `2px solid ${C.line}`, borderRadius: 14, padding: "14px 0", boxSizing: "border-box", font: `${size}px/${leading}px ${MONO}` }}>
        <CodeLines company={c} index={index} />
      </div>
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 6, width: `${(frame / framesFor(c)) * 100}%`, background: C.amber }} />
    </AbsoluteFill>
  );
};
