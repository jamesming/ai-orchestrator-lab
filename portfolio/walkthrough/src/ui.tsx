import type { CSSProperties, ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";

import { C, MONO } from "./theme";

export { C, MONO };
export const money = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Fades and slides its children in, starting at frame `at` of the current scene. */
export const In = ({ at = 0, children, style }: { at?: number; children: ReactNode; style?: CSSProperties }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [at, at + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <div style={{ opacity: t, transform: `translateY(${(1 - t) * 18}px)`, ...style }}>{children}</div>;
};

export const Card = ({ children, color = C.line, style }: { children: ReactNode; color?: string; style?: CSSProperties }) => (
  <div style={{ background: C.card, border: `2px solid ${color}`, borderRadius: 14, padding: "16px 22px", ...style }}>{children}</div>
);
