/* Larkmoor contract retrieval explorer. Plain JS, no build step. Data: window.LMP_DATA (explorer/data.js). */
(function () {
  "use strict";
  const D = window.LMP_DATA, CFG = window.LMP_CONFIG || {}, BM = window.LMP_BM25;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const T = D.territoryNames;

  // ---------- materialize the index
  const CHUNKS = D.chunks.map(c => ({ chunkId: c.id, docId: c.doc, docType: c.type, status: c.st, titleIds: c.tids, clauseType: c.ct,
    heading: c.h, page: c.pg, clauseNo: c.n, text: D.texts[c.x], meta: c.m || {} }));
  const BY_DOC = new Map();
  for (const c of CHUNKS) { if (!BY_DOC.has(c.docId)) BY_DOC.set(c.docId, []); BY_DOC.get(c.docId).push(c); }
  const CASE_TITLES = Object.keys(D.titles).filter(t => D.titles[t].case);

  // ---------- small renderers
  const STATUS_CLASS = { OFFERED: "ok", CARVED_OUT: "warn", CONFLICT: "bad", EXECUTED: "neutral", DRAFT: "bad",
    LICENSED_AUTO: "ok", AWAITING_HUMAN: "warn" };
  const pill = (s, label) => `<span class="pill ${STATUS_CLASS[s] || "neutral"}">${esc(label || s)}</span>`;

  function metaChips(m) {
    const out = [];
    if (m.restriction) {
      const ex = m.restriction.excludedTerritories;
      out.push([`cue "${m.restriction.cue}"`, false]);
      out.push([ex.length ? `excludes ${ex.join(", ")}` : "no territory excluded", ex.length > 0]);
    }
    if (m.expiry !== undefined) out.push([m.expiry ? `rights to ${m.expiry}` : "perpetual", false]);
    for (const e of m.exceptions || []) out.push([`${e.territory} ${e.media.join("/")} ends ${e.expiry}`, true]);
    if (m.outLicense) {
      const o = m.outLicense;
      out.push([`${o.licensee}: ${o.exclusive ? "exclusive" : "non-exclusive"} ${o.media.join("/")} ${o.territory} ${o.start} to ${o.end}`, false]);
      if (o.holdbackMedia.length) out.push([`holdback ${o.holdbackMedia.join("/")} to ${o.end}`, true]);
    }
    if (m.termEnd) out.push([`term ended ${m.termEnd}`, true]);
    if (m.supersededBy) out.push([`superseded by ${m.supersededBy}`, true]);
    if (m.executed) out.push([`executed ${m.executed}`, false]);
    return out.length ? `<div class="chips">${out.map(([t, k]) => `<span class="chip${k ? " key" : ""}">${esc(t)}</span>`).join("")}</div>` : "";
  }

  function highlight(text, qterms) {
    const set = new Set(qterms);
    return text.replace(/([A-Za-z0-9]+)|([^A-Za-z0-9]+)/g, (m, word) =>
      word && set.has(word.toLowerCase()) ? `<mark>${esc(word)}</mark>` : esc(m));
  }

  function hitRow(h, i, top, qterms, opts) {
    const c = h.chunk, req = opts.required && opts.required.includes(c.chunkId);
    const pct = top > 0 ? Math.max(3, 100 * h.score / top) : 0;
    const flags = [req ? `<span class="pill ok" title="The case test requires this chunk in the top 6">required</span>` : "",
                   c.status !== "EXECUTED" ? pill("DRAFT") : ""].join(" ");
    const why = h.terms.length ? `<details class="why"><summary>Why this score (${h.score.toFixed(3)})</summary>
      <div class="table-wrap"><table class="explain"><thead><tr><th>term</th><th>tf</th><th>df</th><th>idf</th><th>contribution</th></tr></thead><tbody>
      ${h.terms.slice().sort((a, b) => b.contrib - a.contrib).map(t => `<tr><td>${esc(t.term)}</td><td>${t.tf}</td><td>${t.df}</td><td>${t.idf.toFixed(3)}</td><td>${t.contrib.toFixed(3)}</td></tr>`).join("")}
      </tbody></table></div><div class="muted" style="font-size:12px">Chunk length ${h.length} tokens. Pool of ${opts.pool} chunks, so idf is computed over that pool only.</div></details>`
      : `<div class="muted" style="font-size:13px">No query term appears in this chunk; it is here only to fill k.</div>`;
    return `<li class="hit${req ? " required" : ""}${c.status !== "EXECUTED" ? " draft" : ""}">
      <button class="row" type="button" aria-expanded="${opts.open ? "true" : "false"}">
        <span class="rank">${i + 1}</span>
        <span><span class="bar"><i style="width:${pct.toFixed(1)}%"></i></span><span class="score">${h.score.toFixed(2)}</span></span>
        <span class="cid">${esc(c.chunkId)}</span>
        <span class="where"><b>${esc(c.heading)}</b> · ${esc(c.docType.replace(/_/g, " ").toLowerCase())} · p.${c.page}</span>
        <span class="flags">${flags}</span>
      </button>
      <div class="detail"${opts.open ? "" : " hidden"}>
        <p class="clause">${highlight(c.text, qterms)}</p>
        ${metaChips(c.meta)}
        ${why}
        <div class="actions"><button class="btn" type="button" data-open-doc="${esc(c.docId)}" data-chunk="${esc(c.chunkId)}">Open ${esc(c.docId)} at this clause</button></div>
      </div></li>`;
  }

  function wireHits(root) {
    root.querySelectorAll(".hit > button.row").forEach(b => b.addEventListener("click", () => {
      const d = b.nextElementSibling, open = d.hidden; d.hidden = !open; b.setAttribute("aria-expanded", String(open));
    }));
  }

  // ---------- CASES view
  let currentCase = 3;
  function renderCaseList() {
    $("#case-list").innerHTML = D.cases.map(c => `<button class="case-btn" type="button" data-case="${c.n}" aria-pressed="${c.n === currentCase}">
      <span class="num">${c.n}</span><span class="who">${esc(c.licensee)}</span>
      <span class="what">${esc(c.territory)} · ${c.lines.length} titles · ${esc(c.finalStatus.replace(/_/g, " ").toLowerCase())}</span></button>`).join("");
    $("#case-list").querySelectorAll(".case-btn").forEach(b => b.addEventListener("click", () => { currentCase = +b.dataset.case; renderCaseList(); renderCase(); }));
  }

  function renderCase() {
    const c = D.cases.find(x => x.n === currentCase);
    let required = 0, found = 0, drafts = 0, pools = 0;
    const blocks = c.lines.map(l => {
      const q = BM.standardQuery(l.title, c.territory);
      const r = BM.search(CHUNKS, q, { titleId: l.titleId, k: 6 });
      const ids = r.hits.map(h => h.chunk.chunkId);
      required += l.must.length; found += l.must.filter(m => ids.includes(m)).length;
      drafts += r.hits.filter(h => h.chunk.status !== "EXECUTED").length; pools += r.stages.afterTitle;
      const top = r.hits.length ? r.hits[0].score : 0;
      const poster = D.titles[l.titleId].poster && CFG.posterBase !== null
        ? `<img class="poster" alt="" src="${esc((CFG.posterBase || "posters/") + l.titleId + ".png")}" loading="lazy">` : `<span class="poster"></span>`;
      const reason = l.status === "OFFERED"
        ? `${money(l.fee)}${l.windowCapped ? ` · window capped at ${l.windowEnd}` : ""}`
        : `${esc(l.reason || "")}${l.availableFrom ? ` · available from ${l.availableFrom}` : ""}`;
      const ranks = l.must.map(m => `${m} → ${ids.includes(m) ? "#" + (ids.indexOf(m) + 1) : "missing"}`).join(" · ");
      return `<article class="tblock">
        <header>${poster}
          <div><h3>${esc(l.title)} <span class="mono muted" style="font-weight:400;font-size:12px">${l.titleId} · tier ${D.titles[l.titleId].tier}</span></h3>
            <div class="reason">${reason}</div></div>
          <div>${pill(l.status)}</div></header>
        <div class="qline"><span class="mono">query:</span> ${esc(q)}<br><span class="mono">filter:</span> titleId = ${l.titleId}, status = EXECUTED → ${r.stages.afterTitle} candidate chunks · <span class="mono">required:</span> ${esc(ranks)}</div>
        <ol class="results">${r.hits.map((h, i) => hitRow(h, i, top, r.qterms, { required: l.must, pool: r.stages.afterTitle, open: false })).join("")}</ol>
      </article>`;
    });
    $("#case-body").innerHTML = `<div class="panel case-head">
        <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:start">
          <h2>Case ${c.n} · ${esc(c.licensee)}</h2>${pill(c.finalStatus)}</div>
        <div class="facts"><span><b>${esc(T[c.territory] || c.territory)}</b></span><span><b>${c.exclusive ? "Exclusive" : "Non-exclusive"}</b> SVOD</span>
          <span><b>${c.window[0]}</b> to <b>${c.window[1]}</b></span><span>discount <b>${c.discountPct}%</b></span>
          <span>license fee <b>${money(c.licenseFeeTotal)}</b> on rate card ${money(c.rateCardTotal)}</span><span class="mono">${esc(c.dealId)}</span></div>
        ${c.tierReasons.length ? `<div class="chips">${c.tierReasons.map(r => `<span class="chip key">${esc(r)}</span>`).join("")}</div>` : ""}
        <div class="trap"><strong>The trap.</strong> ${esc(c.trap)}</div>
        <div class="stats">
          <div class="stat"><div class="v">${found}/${required}</div><div class="k">required chunks in top 6 (recall@6 ${Math.round(100 * found / required)}%)</div></div>
          <div class="stat"><div class="v">${drafts}</div><div class="k">draft chunks retrieved</div></div>
          <div class="stat"><div class="v">${pools}</div><div class="k">candidate chunks ranked across ${c.lines.length} titles</div></div>
        </div></div>
      <div class="titles">${blocks.join("")}</div>`;
    wireHits($("#case-body")); wireDocButtons($("#case-body"));
  }

  // ---------- SEARCH view
  let activePreset = null;
  function initSearch() {
    const sel = $("#title");
    const opt = (t) => `<option value="${t}">${t} · ${esc(D.titles[t].name)}</option>`;
    const others = Object.keys(D.titles).filter(t => !D.titles[t].case).sort((a, b) => D.titles[a].name.localeCompare(D.titles[b].name));
    sel.innerHTML = `<option value="">All titles (no titleId filter)</option><optgroup label="Demo case titles">${CASE_TITLES.map(opt).join("")}</optgroup>
      <optgroup label="Rest of the library">${others.map(opt).join("")}</optgroup>`;
    $("#presets").innerHTML = D.presets.map((p, i) => `<button class="preset" type="button" data-p="${i}" aria-pressed="false">${esc(p.label)}</button>`).join("");
    $("#presets").querySelectorAll(".preset").forEach(b => b.addEventListener("click", () => applyPreset(+b.dataset.p)));
    $("#search-form").addEventListener("submit", e => { e.preventDefault(); activePreset = null; markPreset(); runSearch(); });
    ["#title", "#k", "#exec"].forEach(s => $(s).addEventListener("change", () => { activePreset = null; markPreset(); runSearch(); }));
    applyPreset(2);
  }
  function markPreset() { $("#presets").querySelectorAll(".preset").forEach(b => b.setAttribute("aria-pressed", String(+b.dataset.p === activePreset))); }
  function applyPreset(i) {
    const p = D.presets[i]; activePreset = i;
    $("#q").value = p.query; $("#title").value = p.titleId || ""; $("#exec").checked = p.executedOnly; markPreset(); runSearch();
  }
  function runSearch() {
    const q = $("#q").value.trim(), titleId = $("#title").value || null, k = +$("#k").value, ex = $("#exec").checked;
    const r = BM.search(CHUNKS, q, { titleId, k, executedOnly: ex });
    const s = r.stages;
    $("#pipeline").innerHTML = `
      <div class="stage"><div class="n">${s.total.toLocaleString()}</div><div class="t">chunks in the index</div></div>
      <div class="stage${ex ? "" : " off"}"><div class="n">${ex ? s.afterStatus.toLocaleString() : "OFF"}</div><div class="t">${ex ? `status = EXECUTED (−${s.droppedNonExecuted} draft)` : "status filter disabled"}</div></div>
      <div class="stage"><div class="n">${s.afterTitle.toLocaleString()}</div><div class="t">${titleId ? `titleId = ${titleId}` : "no title filter"}</div></div>
      <div class="stage"><div class="n">${r.hits.length}</div><div class="t">BM25 top ${k}</div></div>`;
    const p = activePreset !== null ? D.presets[activePreset] : null;
    $("#preset-note").innerHTML = p ? `<div class="note">${esc(p.note)}</div>` : "";
    const top = r.hits.length ? r.hits[0].score : 0;
    $("#search-results").innerHTML = !q ? `<li class="empty">Type a query, or pick one of the examples.</li>`
      : r.hits.length ? r.hits.map((h, i) => hitRow(h, i, top, r.qterms, { pool: s.afterTitle, open: i < 3 })).join("")
      : `<li class="empty">No chunks match these filters.</li>`;
    wireHits($("#search-results")); wireDocButtons($("#search-results"));
  }

  // ---------- LIBRARY view
  function indexRestrictions(tid) {
    const ex = new Set();
    for (const c of CHUNKS) if (c.status === "EXECUTED" && c.titleIds.includes(tid) && c.meta.restriction)
      c.meta.restriction.excludedTerritories.forEach(t => ex.add(t));
    return [...ex].sort();
  }
  function renderLibrary() {
    const all = $("#lib-all").checked;
    const tids = (all ? Object.keys(D.titles) : CASE_TITLES).slice().sort();
    const docsFor = tid => Object.entries(D.docs).filter(([, d]) => d.tids.includes(tid));
    const rows = tids.map(tid => {
      const t = D.titles[tid], av = D.avails[tid], ix = indexRestrictions(tid);
      const dbx = [...new Set(av.restrictions.flatMap(r => r.excluded))].sort();
      const missing = ix.filter(x => !dbx.includes(x));
      const docs = docsFor(tid).map(([id, d]) => `<button class="doclink" type="button" data-open-doc="${esc(id)}">${esc(id)}${d.st === "DRAFT" ? " (draft)" : ""}</button>`).join("");
      return `<tr class="${missing.length ? "stale" : ""}"><td class="mono">${tid}</td><td>${esc(t.name)}<div class="muted" style="font-size:12px">${t.year} · tier ${t.tier}</div></td>
        <td>${av.expiry || "perpetual"}</td>
        <td>${dbx.length ? "excl. " + dbx.join(", ") : "<span class=muted>none</span>"}<div class="muted" style="font-size:12px">reconciled ${av.reconciled}</div></td>
        <td>${ix.length ? "excl. " + ix.join(", ") : "<span class=muted>none</span>"}</td>
        <td>${av.outLicenses.map(o => `${esc(o.licensee)} ${o.territory} ${o.media.join("/")} to ${o.end}${o.holdback.length ? ` (holdback ${o.holdback.join("/")})` : ""}`).join("<br>") || "<span class=muted>none</span>"}</td>
        <td>${missing.length ? pill("CARVED_OUT", "STALE: " + missing.join(", ")) : pill("OFFERED", "agrees")}</td>
        <td><div class="doclinks">${docs}</div></td></tr>`;
    });
    $("#lib-count").textContent = `${tids.length} titles`;
    $("#lib").innerHTML = `<thead><tr><th>ID</th><th>Title</th><th>Rights-in expiry</th><th>Avails DB restrictions</th><th>Executed-contract restrictions</th><th>Out-licenses (DB)</th><th>Reconciliation</th><th>CLM documents</th></tr></thead><tbody>${rows.join("")}</tbody>`;
    wireDocButtons($("#lib"));
    const st = D.reconciliation.staleTitles;
    $("#recon").innerHTML = `<div class="stats"><div class="stat"><div class="v">${D.reconciliation.titlesChecked}</div><div class="k">titles reconciled</div></div>
      <div class="stat"><div class="v">${Object.keys(st).length}</div><div class="k">disagreement found</div></div></div>
      ${Object.entries(st).map(([tid, s]) => `<div class="trap" style="margin-top:10px"><strong>${tid} ${esc(s.name)}.</strong> Executed contracts exclude ${s.inContractsNotInDb.join(", ")}; the avails DB has no restriction. Evidence: ${s.evidence.map(e => `<button class="doclink" type="button" data-open-doc="${esc(e.split("#")[0].replace("-DRAFT", ""))}" data-chunk="${esc(e)}">${esc(e)}</button>`).join(", ")}. This is case 3's <span class="mono">AVAILS_RECORD_STALE</span>.</div>`).join("")}`;
    wireDocButtons($("#recon"));
  }

  // ---------- document drawer
  let lastFocus = null;
  function wireDocButtons(root) {
    root.querySelectorAll("[data-open-doc]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); openDoc(b.dataset.openDoc, b.dataset.chunk); }));
  }
  function openDoc(docId, chunkId) {
    const d = D.docs[docId], chunks = BY_DOC.get(docId) || [];
    if (!d) return;
    lastFocus = document.activeElement;
    const target = chunkId ? chunks.find(c => c.chunkId === chunkId) : null;
    $("#drawer-id").textContent = docId;
    $("#drawer-title").textContent = d.title;
    $("#drawer-meta").innerHTML = [pill(d.st), `<span class="chip">${esc(d.type.replace(/_/g, " ").toLowerCase())}</span>`,
      `<span class="chip">dated ${esc(d.dated)}</span>`, `<span class="chip">${esc(d.cp || "")}</span>`,
      ...d.tids.map(t => `<span class="chip">${t} ${esc(D.titles[t] ? D.titles[t].name : "")}</span>`)].join("");
    const pdf = CFG.pdfBase ? `<a class="btn" href="${esc(CFG.pdfBase + docId + ".pdf")}${target ? "#page=" + target.page : ""}" target="_blank" rel="noopener">Open the original PDF${target ? " at page " + target.page : ""}</a>`
      : `<span class="muted" style="font-size:12.5px">The original PDF is <span class="mono">fixtures/clm/pdf/${esc(docId)}.pdf</span> in the repo; this view rebuilds it from the index chunks.</span>`;
    $("#drawer-extra").innerHTML = (d.st === "DRAFT" ? `<div class="draftbar">DRAFT, not executed. rights.search_contracts never returns this document.</div>` : "") +
      `<div class="actions" style="margin-top:6px">${pdf}</div>`;
    $("#drawer-body").innerHTML = chunks.map(c => `<div class="dclause${target && c.chunkId === target.chunkId ? " target" : ""}" id="dc-${esc(c.chunkId.replace(/[^A-Za-z0-9]/g, "_"))}">
        <div class="pg">p.${c.page}</div>
        <div><h4>${c.clauseNo ? c.clauseNo + ". " : ""}${esc(c.heading)}</h4><p>${esc(c.text)}</p>
          <div class="cidtag">${esc(c.chunkId)} · ${esc(c.clauseType)}</div>${Object.keys(c.meta).length ? `<div style="margin-top:6px">${metaChips(c.meta)}</div>` : ""}</div></div>`).join("");
    $("#scrim").hidden = false; $("#drawer").hidden = false;
    $("#drawer-close").focus();
    const el = target ? $("#dc-" + target.chunkId.replace(/[^A-Za-z0-9]/g, "_")) : null;
    if (el) el.scrollIntoView({ block: "center" }); else $("#drawer-body").scrollTop = 0;
  }
  function closeDoc() { $("#scrim").hidden = true; $("#drawer").hidden = true; if (lastFocus) lastFocus.focus(); }
  $("#drawer-close").addEventListener("click", closeDoc);
  $("#scrim").addEventListener("click", closeDoc);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#drawer").hidden) closeDoc(); });

  // ---------- routing
  const VIEWS = ["cases", "search", "library"];
  function route() {
    const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "cases";
    VIEWS.forEach(x => { $("#view-" + x).hidden = x !== v; });
    document.querySelectorAll("nav.tabs a").forEach(a => {
      if (a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", route);
  $("#lib-all").addEventListener("change", renderLibrary);

  renderCaseList(); renderCase(); initSearch(); renderLibrary(); route();
})();
