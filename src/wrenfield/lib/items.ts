// Per-item approval: a review is a list of separate items, each with a stable ID, so a person can accept some and decline others.
import type { Draft } from "../state.js";

export type Item = { id: string; kind: "diagnosis" | "order"; label: string };

export const itemsOf = (d: Pick<Draft, "suggestions" | "orders">): Item[] => [
  ...d.suggestions.map((s) => ({ id: `dx:${s.code}`, kind: "diagnosis" as const, label: s.label })),
  ...d.orders.map((o) => ({ id: `order:${o.name}`, kind: "order" as const, label: o.name })),
];

/** The draft with only the accepted items. Its reviewHash is what the person's signature has to cover. */
export const narrow = (d: Draft, accept: string[]): Draft => ({
  ...d,
  suggestions: d.suggestions.filter((s) => accept.includes(`dx:${s.code}`)),
  orders: d.orders.filter((o) => accept.includes(`order:${o.name}`)),
});
