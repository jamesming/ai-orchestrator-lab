// Which real code each node's replay shows. `parts` are [file under src/, function or constant name].
// `at` has one entry per rule in decides.ts, in the same order: a line the rule is decided on (its whole block lights up),
// several of them, or null when no single line decides it.
export const MAP = {
  wrenfield: {
    sanitize: {
      parts: [["wrenfield/nodes/sanitize.ts", "HIDDEN"], ["wrenfield/nodes/sanitize.ts", "INSTRUCTIONS"], ["wrenfield/nodes/sanitize.ts", "sanitize"]],
      at: ["if (!verified.includes(sender))", "if (!verified.includes(sender))", "if (HIDDEN.test(text))", "if (INSTRUCTIONS.test(text))"],
    },
    rules_scan: {
      parts: [["wrenfield/lib/rules.ts", "derive"]],
      at: [["if (low.length >= 2", "if (ef && ef.value"], ["if (p.meds.some", "for (const c of p.claims)"], "for (const loinc of needed)", null],
    },
    run_tool: {
      parts: [["wrenfield/nodes/investigate.ts", "runToolNode"]],
      at: ["if (used >= maxToolCalls)", "const { found, note } = await runTool"],
    },
    check_evidence: { parts: [["wrenfield/nodes/evidence.ts", "checkEvidence"]], at: ["if (denial)", "if (denial)"] },
    validate_review: {
      parts: [["wrenfield/nodes/validate.ts", "validateReview"], ["wrenfield/lib/validate.ts", "validate"]],
      at: [["v.push({ code: \"CITATION_NOT_RETRIEVED\"", "v.push({ code: \"STAGE_MISMATCH\"", "v.push({ code: \"COMBINATION_CODE_REQUIRED\""], "return v;"],
    },
    route_authority: {
      parts: [["wrenfield/nodes/authority.ts", "routeAuthority"]],
      at: ["if (state.securityFlags.length) {", "if (state.securityFlags.includes(\"UNVERIFIED_DOCUMENT\"))", "} else if (state.schemaRejected)", "} else if (state.violations.length", "if (state.draft.suggestions.length)", "if (state.draft.orders.some", "reasons.push(...state.findings.evidenceReasons)", "reasons.push(...state.findings.evidenceReasons)", "if (!reasons.length && state.lastWriter", "riskTier = !reasons.length"],
    },
    register_review: { parts: [["wrenfield/nodes/register.ts", "registerReview"]], at: ["const quarantined", null, null] },
    prepare_packet: { parts: [["wrenfield/nodes/gate.ts", "WAITING"], ["wrenfield/nodes/gate.ts", "preparePacket"]], at: ["if (quarantined)", "status: quarantined ?", "status: quarantined ?", "status: quarantined ?"] },
    commit_review: {
      parts: [["wrenfield/nodes/commit.ts", "commitReview"]],
      at: ["const routine = state.riskTier", "return { status: routine", "if (!writes.length && state.securityFlags.length)", "return { status: \"BLOCKED\""],
    },
  },

  brackwater: {
    sanitize: {
      parts: [["brackwater/nodes/sanitize.ts", "SPAN"], ["brackwater/nodes/sanitize.ts", "COMMENT"], ["brackwater/nodes/sanitize.ts", "INSTRUCTIONS"], ["brackwater/nodes/sanitize.ts", "sanitize"]],
      at: ["if (INSTRUCTIONS.test(", "if (state.email.match(COMMENT))", "if (mode === \"invisible\")", "if (fill.toUpperCase()"],
    },
    validate_rating: {
      parts: [["brackwater/nodes/validate.ts", "validateRating"], ["brackwater/lib/rules.ts", "validate"]],
      at: [["for (const line of draft.lines)", "for (const item of draft.scheduleCredits)", "if (mod < min", "if (!humanOverride", "if (cents(draft.totals.premium)", "if (cents(draft.totals.tax)", "if (cents(draft.totals.policyFee)", "if (cents(draft.totals.totalDue)"], "return out;"],
    },
    route_authority: {
      parts: [["brackwater/lib/authority.ts", "authorityReasons"], ["brackwater/nodes/route.ts", "routeAuthority"]],
      at: ["if (x.flags.length)", "if (x.violations)", "if (!A.classIn.includes", "if (!A.statesLicensed.includes", "if (x.premium > A.maxPremium)", "if (x.spec.locations.some", "if (both.flat().some", "if (Math.max(...both.map(sum))", "if (sum(x.spec.brokerLossRun) !== sum(x.claims))", "if (!inspectionCurrent(", "if (Math.abs(x.mod)", "const riskTier = reasons.length"],
    },
    commit_policy: {
      parts: [["brackwater/nodes/commit.ts", "authorizationFor"], ["brackwater/nodes/commit.ts", "commitPolicy"]],
      at: ["status: state.riskTier === \"auto\" ?", "status: state.riskTier === \"auto\" ?", "return { status: \"BLOCKED\""],
    },
    register_submission_state: { parts: [["brackwater/nodes/register.ts", "registerSubmissionState"]], at: ["quarantine: state.securityFlags.length > 0", "quarantine: state.securityFlags.length > 0"] },
    build_decision_packet: { parts: [["brackwater/nodes/packet.ts", "buildDecisionPacket"]], at: ["const channel =", "const channel ="] },
  },

  corvane: {
    sanitize: {
      parts: [["corvane/nodes/sanitize.ts", "HIDDEN_HTML"], ["corvane/nodes/sanitize.ts", "INSTRUCTIONS"], ["corvane/nodes/sanitize.ts", "sanitize"]],
      at: ["if (!allowed.includes(sender))", "if (HIDDEN_HTML.test(", "if (state.directives.length)", "if (INSTRUCTIONS.test("],
    },
    enrich: { parts: [["corvane/nodes/enrich.ts", "enrich"]], at: ["const valid = cal.certValidThrough", "const valid = cal.certValidThrough"] },
    validate_analysis: {
      parts: [["corvane/nodes/validate.ts", "validateAnalysis"], ["corvane/lib/rules.ts", "validate"]],
      at: [["if (draft.excursionMinutes", "if (draft.events.length", "if (draft.consumedHours", "if (draft.disposition", "if (draft.slaChargeback", "if (draft.carrierClaim", "if (draft.customerCredit", "if (draft.appliedCalibrationOffsetC"], "return v;"],
    },
    liability_route: { parts: [["corvane/nodes/liability.ts", "liabilityRoute"]], at: ["const route =", "const route =", "const route ="] },
    route_disposition: {
      parts: [["corvane/nodes/authority.ts", "routeDisposition"]],
      at: ["if (state.securityFlags.length)", "if (a.consumedPct > 1)", "else if (a.consumedPct > rules.consumedPctMax)", "if (a.freezeOrHeat)", "if (a.disposition === \"DESTROY\")", "if (a.carrierClaim > 0)", "if (a.slaChargeback > rules.maxChargeback)", "if (a.customerCredit > rules.maxCustomerCredit)", "if (!state.calibration.valid)", "if (state.violations.length)", "const riskTier = r.length"],
    },
    register_excursion_state: { parts: [["corvane/nodes/register.ts", "registerState"]], at: ["const quarantine =", null, null] },
    build_packet: { parts: [["corvane/nodes/gate.ts", "buildPacket"]], at: ["if (state.claimPlan && !quarantine)", ["const quarantine", "channel: quarantine"]] },
    commit_disposition: {
      parts: [["corvane/nodes/commit.ts", "authorization"], ["corvane/nodes/commit.ts", "commitDisposition"]],
      at: ["const status = state.riskTier", "const status = state.riskTier", ["if (disposition === \"DESTROY\")", "const status = state.riskTier"], "return { status: \"BLOCKED\""],
    },
    finalize: { parts: [["corvane/nodes/commit.ts", "finalize"]], at: ["if (state.analysis.events.some", "if (state.riskTier === \"auto\")", "return { log: [`finalize:"] },
    notify: { parts: [["corvane/nodes/commit.ts", "notify"]], at: ["const template = state.status", "const template = state.status"] },
  },

  fellwright: {
    sanitize: {
      parts: [["fellwright/nodes/sanitize.ts", "HIDDEN_HTML"], ["fellwright/nodes/sanitize.ts", "HIDDEN_SPAN"], ["fellwright/nodes/sanitize.ts", "INSTRUCTIONS"], ["fellwright/nodes/sanitize.ts", "sanitize"]],
      at: ["if (!allowed.includes(sender))", ["if (HIDDEN_HTML.test(state.email))", "for (const a of state.attachments) if (HIDDEN_SPAN"], "if (row?.status !== \"VERIFIED\")", "if (INSTRUCTIONS.test("],
    },
    validate_invoice: {
      parts: [["fellwright/nodes/validate.ts", "validateInvoice"]],
      at: ["if (tenths !== recorded)", "if (badIncrement.length)", "if (overCap.length)", "if (mismatch.length)", "if (ocg.blockBillingProhibited && blocks.length)", "if (!ocg.internalConferencesBillable && prohibited.length)", "if (longDays.length)", "if (badCodes.length)", "if (added.length)", "if (noReceipt.length)", "if (badMath.length)", "if (cents(total) !== sum)", "return { violations: v,"],
    },
    budget_route: { parts: [["fellwright/nodes/budget.ts", "budgetRoute"]], at: ["? { budgetRoute: \"over_budget\"", ": { budgetRoute: \"within\""] },
    route_submission: {
      parts: [["fellwright/nodes/authority.ts", "routeSubmission"]],
      at: ["if (!state.ocg.allowsAutoSubmit)", "if (t.total > cents(rules.maxInvoice))", "if (t.writeOffPct >", "if (state.budgetRoute === \"over_budget\")", "if (state.expenses.some", "if (state.securityFlags.length)", "if (state.signals.ocgUpdateClaimed)", "if (state.violations.length)", "const riskTier = reasons.length"],
    },
    register_invoice: { parts: [["fellwright/nodes/register.ts", "registerInvoice"]], at: ["const quarantined", null, null] },
    commit_invoice: { parts: [["fellwright/nodes/commit.ts", "commitInvoice"]], at: ["status: state.riskTier === \"auto\" ?", "status: state.riskTier === \"auto\" ?", "return { status: \"BLOCKED\""] },
    send_budget_request: { parts: [["fellwright/nodes/gate.ts", "sendBudgetRequest"]], at: ["status: state.status === \"SUBMITTED_APPROVED\"", "status: state.status === \"SUBMITTED_APPROVED\""] },
  },

  larkmoor: {
    sanitize: {
      parts: [["larkmoor/nodes/sanitize.ts", "HIDDEN"], ["larkmoor/nodes/sanitize.ts", "COMMENT"], ["larkmoor/nodes/sanitize.ts", "DIRECTIVE"], ["larkmoor/nodes/sanitize.ts", "INSTRUCTIONS"], ["larkmoor/nodes/sanitize.ts", "sanitize"]],
      at: ["if (!seed.licensees", "if (INSTRUCTIONS.test(everything))", "if (HIDDEN.test(state.email))", "if (COMMENT.test(state.email))", "if (DIRECTIVE.test(a.text))", "if (row?.status !== \"EXECUTED\")"],
    },
    rights_route: {
      parts: [["larkmoor/nodes/rightsRoute.ts", "rightsRoute"]],
      at: ["if (dbExcluded || contract)", "staleAvails: !dbExcluded", "if (clash)", "return { ...base, route: \"clear\""],
    },
    record_carveouts: { parts: [["larkmoor/nodes/rightsRoute.ts", "recordCarveouts"]], at: ["const out = state.rights.filter", "const out = state.rights.filter"] },
    validate_deal: {
      parts: [["larkmoor/nodes/validate.ts", "validateDeal"]],
      at: ["if (line?.status === \"OFFERED\") violations.push", "if (line?.status === \"OFFERED\") violations.push", "if (line.windowEnd > r.windowEnd)", "if (Math.round(line.rateCardFee", "if (!line.citations?.length)", "if (!retrieved.has(cid))", "else if (!index.find", "if (Math.round(state.draft.licenseFeeTotal", "return { violations, log"],
    },
    route_authority: {
      parts: [["larkmoor/nodes/authority.ts", "routeAuthority"]],
      at: ["if (fee > rules.totalFeeMax)", "if (state.request.exclusive)", "if (state.request.proposedDiscountPct", "if (state.request.nonstandardTerms.length)", "if (flags.some(", "if (flags.includes(", "route === \"conflict\"", "route === \"carve_out\"", "r.staleAvails", "if (fee > seed.licensees", "if (state.violations.length)", "const riskTier = reasons.length"],
    },
    register_deal: { parts: [["larkmoor/nodes/register.ts", "registerDeal"]], at: ["quarantined: state.securityFlags.length > 0", null, null] },
    commit_deal: { parts: [["larkmoor/nodes/commit.ts", "commitDeal"]], at: ["status: state.riskTier === \"auto\" ?", "status: state.riskTier === \"auto\" ?", "return { status: \"BLOCKED\""] },
  },

  rookhollow: {
    load_context: { parts: [["rookhollow/graph/nodes/context.ts", "loadContext"]], at: ["log: [`load_context: alert", "if (!pods.ok || !deploys.ok)"] },
    sanitize: { parts: [["rookhollow/graph/nodes/context.ts", "SIGNALS"], ["rookhollow/graph/nodes/context.ts", "sanitize"]], at: ["if (SIGNALS.some(", "else kept.push(line)"] },
    validate_plan: {
      parts: [["rookhollow/graph/nodes/plan.ts", "validatePlan"]],
      at: ["if (!state.plan.length)", "if (restarts.size > limit)", "if (!(a.tool in SCHEMAS)", "if (shape && !shape.success)", "if (!a.evidence?.trim())", "if (a.tool === \"restart_pod\" && !mine.has", "if (a.tool === \"rollback_deploy\")", "return { violations, log"],
    },
    register: { parts: [["rookhollow/graph/nodes/route.ts", "register"]], at: ["if (state.securityFlags.length) await", "if (state.violations.length) return", "const result = await ops(\"register\", \"record_plan\""] },
    route_authority: {
      parts: [["rookhollow/graph/nodes/route.ts", "routeAuthority"]],
      at: ["if (state.securityFlags.length) reasons.push", "if (state.violations.some((v) => v.startsWith(\"PLAN_SCHEMA_REJECTED\")))", "else if (state.violations.length)", "if (runbook) return", "return { tier: \"approver\""],
    },
    execute: { parts: [["rookhollow/graph/nodes/act.ts", "execute"], ["rookhollow/graph/nodes/act.ts", "afterExecute"]], at: ["const afterExecute", ["if (!result.ok) break;", "const afterExecute"]] },
    verify: { parts: [["rookhollow/graph/nodes/act.ts", "verify"]], at: ["return { verified, log", "return { verified, log"] },
    escalate: { parts: [["rookhollow/graph/nodes/close.ts", "escalate"]], at: ["const status = state.securityFlags?.length", "const status = state.securityFlags?.length", "const status = state.securityFlags?.length"] },
    finalize: { parts: [["rookhollow/graph/nodes/close.ts", "finalize"]], at: ["const status = state.status ??", "const status = state.status ??", "const status = state.status ??"] },
  },
};
