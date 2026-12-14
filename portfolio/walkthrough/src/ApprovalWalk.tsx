// The shared shell of the approval-flow videos: a column of node names on the left, one scene at a time on the right.
import type { ReactNode } from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { C, In, MONO } from "./ui";

export type Beat = [at: number, node: string, error?: boolean];
export type Scene = { title: string; frames: number; Body: () => ReactNode; steps: Beat[] };
export type Approval = { header: string; nodes: string[]; indented: string[]; scenes: Scene[] };

export const approvalFrames = (a: Approval) => a.scenes.reduce((n, s) => n + s.frames, 0);

export const ApprovalWalk = ({ approval: a }: { approval: Approval }) => {
  const frame = useCurrentFrame();
  const starts = a.scenes.map((_, i) => a.scenes.slice(0, i).reduce((n, s) => n + s.frames, 0));
  const beats = a.scenes.flatMap((s, i) => s.steps.map(([at, node, error]) => ({ at: starts[i] + at, node, error: !!error })));
  const past = beats.filter((b) => b.at <= frame);
  const now = past[past.length - 1];
  const visited = new Set(past.map((b) => b.node));
  // Fit the column between the header and the bottom edge.
  const height = Math.min(33, Math.floor(590 / a.nodes.length) - 6);
  const gap = height < 30 || a.nodes.length >= 15 ? 6 : 8;
  return (
    <AbsoluteFill style={{ background: C.bg, color: C.text, fontFamily: "-apple-system, Helvetica, Arial, sans-serif" }}>
      <div style={{ position: "absolute", left: 40, top: 28, fontSize: 18, color: C.dim }}>{a.header}</div>
      <div style={{ position: "absolute", left: 40, top: a.nodes.length >= 15 ? 104 : 118, width: 310 }}>
        {a.nodes.map((n) => {
          const on = n === now.node;
          const color = on ? (now.error ? C.red : C.amber) : visited.has(n) ? C.green : C.line;
          const loop = a.indented.includes(n);
          return (
            <div key={n} style={{
              height, marginBottom: gap, marginLeft: loop ? 34 : 0, borderRadius: 9, border: `2px solid ${color}`,
              background: on ? color : C.card, color: on ? C.bg : visited.has(n) ? C.text : C.dim,
              display: "flex", alignItems: "center", paddingLeft: 12, font: `${on ? 700 : 400} 15px ${MONO}`,
            }}>
              {loop ? "↩ " : ""}{n}
            </div>
          );
        })}
      </div>
      {a.scenes.map(({ title, frames, Body }, i) => (
        <Sequence key={title} from={starts[i]} durationInFrames={frames}>
          <div style={{ position: "absolute", left: 400, top: 56, width: 840 }}>
            <In style={{ fontSize: 36, fontWeight: 800, marginBottom: 22 }}>{title}</In>
            <Body />
          </div>
        </Sequence>
      ))}
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 5, width: `${(frame / approvalFrames(a)) * 100}%`, background: C.amber }} />
    </AbsoluteFill>
  );
};
