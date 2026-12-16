// Step 6: Branch B. Decide per title: clear, carve_out or conflict.
// It reads RECORDS (the avails DB + chunk metadata), never LLM text. The model explains rights; it doesn't decide them.
import { db } from "../lib/data.js";
import type { S, TitleRights } from "../state.js";

const parse = (s: string) => JSON.parse(s) as string[];

export function rightsRoute(state: S) {
  const { territory, windowStart, windowEnd } = state.request;
  const rights: TitleRights[] = state.titleIds.map((titleId) => {
    const t = db.prepare("SELECT name, tier FROM titles WHERE title_id = ?").get(titleId) as { name: string; tier: string };
    const base = { titleId, title: t.name, tier: t.tier, staleAvails: false };

    // 1. How long do we hold the rights in this territory? (DB: rights_in + territory_exceptions)
    const r = db.prepare("SELECT expiry FROM rights_in WHERE title_id = ?").get(titleId) as { expiry: string | null };
    const exc = db.prepare("SELECT media, expiry FROM territory_exceptions WHERE title_id = ? AND territory = ?").all(titleId, territory) as { media: string; expiry: string }[];
    let expiry = r.expiry;
    for (const e of exc) if (parse(e.media).includes("SVOD")) expiry = e.expiry;
    const capped = expiry && expiry < windowEnd ? expiry : windowEnd;

    // 2. Is a song not cleared here? Check the DB AND the retrieved contracts.
    const dbExcluded = (db.prepare("SELECT excluded_territories FROM restrictions WHERE title_id = ?").all(titleId) as { excluded_territories: string }[])
      .some((x) => parse(x.excluded_territories).includes(territory));
    const contract = state.evidence[titleId].find((c) => c.restriction?.excludedTerritories.includes(territory));
    if (dbExcluded || contract) {
      return { ...base, route: "carve_out" as const, windowEnd: capped, staleAvails: !dbExcluded,
               reason: `music not cleared: ${contract?.restriction?.cue ?? "see avails DB"}${contract ? ` (${contract.chunkId})` : ""}` };
    }

    // 3. Did we already license it to someone else, or promise a holdback? (DB: out_licenses)
    const outs = db.prepare("SELECT * FROM out_licenses WHERE title_id = ? AND territory = ?").all(titleId, territory) as any[];
    const clash = outs.find((o) => [...parse(o.media), ...parse(o.holdback_media)].includes("SVOD") &&
                                   o.start_date <= capped && windowStart <= o.end_date);
    if (clash) {
      return { ...base, route: "conflict" as const, windowEnd: capped,
               reason: `${clash.out_license_id} ${clash.licensee}: SVOD blocked through ${clash.end_date}` };
    }
    return { ...base, route: "clear" as const, windowEnd: capped };
  });
  return {
    rights,
    log: rights.map((x) => `rights_route: ${x.title} -> ${x.route}${x.reason ? ` (${x.reason})` : ""}` +
                           `${x.staleAvails ? " [AVAILS DB IS STALE]" : ""}${x.windowEnd < state.request.windowEnd ? ` [window capped at ${x.windowEnd}]` : ""}`),
  };
}

// The edge after rights_route: any title we can't offer gets recorded first.
export const afterRights = (state: S) => (state.rights.some((r) => r.route !== "clear") ? "record_carveouts" : "draft_deal");

export function recordCarveouts(state: S) {
  const out = state.rights.filter((r) => r.route !== "clear");
  return { log: [`record_carveouts: ${out.map((r) => `${r.title} (${r.route})`).join(", ")}`] };
}
