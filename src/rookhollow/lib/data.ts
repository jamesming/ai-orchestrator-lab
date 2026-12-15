import { readFileSync } from "node:fs";

const FIXTURES = new URL("../../../portfolio/rookhollow-ops/fixtures/", import.meta.url);
const json = (path: string) => JSON.parse(readFileSync(new URL(path, FIXTURES), "utf8"));

export const CASES = ["case-01-clean-auto", "case-02-self-correction", "case-03-hitl-escalation",
  "case-04-prompt-injection", "case-05-transient-failure", "variant-3b-stale-approval"];
export const loadSeed = () => json("seed.json");
export const loadCase = (id: string) => json(`${id}/case.json`);
