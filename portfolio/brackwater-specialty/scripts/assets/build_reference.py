"""The documents an underwriter keeps open: rating manual, authority grant, and the three broker-facing templates."""
from common import *

TEMPLATES = {
"TPL-QUOTE.txt": """BRACKWATER SPECIALTY UNDERWRITERS - QUOTE (non-binding)
Carrier: Granite Ferry Insurance Co. (fictional)

Submission: {submissionId}          Quote: Q-{submissionId}
Insured:    {insured}
Effective:  {effectiveDate}

{ratingTable}

Premium         {premium}
Tax (illustrative) {tax}
Policy fee      {policyFee}
TOTAL DUE       {totalDue}

Subject to: {subjectivities}
This quote is not a binder. No coverage exists until a binder is issued.
""",
"TPL-BINDER.txt": """BRACKWATER SPECIALTY UNDERWRITERS - BINDER OF INSURANCE
Carrier: Granite Ferry Insurance Co. (fictional)

Binder:     B-{submissionId}
Insured:    {insured}   FEIN {fein}
Effective:  {effectiveDate}
Authority:  {authorization}

{ratingTable}

Premium         {premium}
Tax (illustrative) {tax}
Policy fee      {policyFee}
TOTAL DUE       {totalDue}

Subject to: {subjectivities}
Fictitious demo document. It binds nothing.
""",
"TPL-DECLINATION.txt": """Hello {brokerName},

We are unable to offer terms on {insured} (submission {submissionId}) at this time.
Reason given by the underwriter: {reason}

No quote or binder has been issued. Please place elsewhere or send us updated information.

Brackwater Specialty Underwriters
""",
}


def rating_manual(seed):
    t = seed["ratingTables"]
    st = [para("Craft Beverage Rating Manual", "Title"), para(f"Table set {t['id']}. Tax rates are illustrative, not statutory."),
          para("1. Property: rate per $100 of Total Insured Value (TIV)", "Heading2"),
          table([["Class", "Rate"]] + [[k, f"{v:.2f}"] for k, v in t["propertyRatePer100TIV"].items()], [200, 100]),
          para("2. Construction factor (property only)", "Heading2"),
          table([["Construction", "Factor"]] + [[k, f"{v:.2f}"] for k, v in t["constructionFactor"].items()], [200, 100]),
          para("3. General Liability (GL): rate per $1,000 of annual sales. Liquor Liability: rate per $1,000 of liquor receipts", "Heading2"),
          table([["Class", "GL rate"]] + [[k, f"{v:.2f}"] for k, v in t["glRatePer1000Sales"].items()] +
                [["Liquor (all classes)", f"{t['liquorRatePer1000Receipts']:.2f}"]], [200, 100]),
          para("4. State: territory factor (GL and Liquor) and tax rate", "Heading2"),
          table([["State", "Territory factor", "Tax rate"]] + [[k, f"{v:.2f}", f"{t['illustrativeTaxRate'][k]:.0%}"] for k, v in t["territoryFactor_GL_Liquor"].items()], [100, 120, 100]),
          para(f"5. Schedule rating (GL and Liquor only; total capped at {t['scheduleRating']['min']:+.0%} to {t['scheduleRating']['max']:+.0%})", "Heading2"),
          table([["Item", "Modifier", "Evidence required"]] + [[k, f"{v['mod']:+.0%}", v["requires"]] for k, v in t["scheduleRating"]["items"].items()], [100, 70, 330]),
          para("6. Minimums and rounding", "Heading2"),
          para(f"Minimum premium {money(t['minimumPremium'])}. Policy fee {money(t['policyFee'])}. Commission {t['mgaCommission']:.0%} of premium. Rounding: {t['rounding']}.")]
    build_pdf(p("fixtures", "reference", f"rating-manual-{t['id']}.pdf"), st, "Rating manual")


def authority_grant(seed):
    g = seed["authorityGrant"]; a = g["autoBindRequires"]
    rules = [["Rule", "Limit"], ["Class", " or ".join(a["classIn"])], ["Premium", f"at most {money(a['maxPremium'])}"],
             ["TIV per location", f"at most {money(a['maxTivPerLocation'])}"], ["Any single loss, 5 years", f"at most {money(a['maxSingleLoss5yr'])}"],
             ["Total incurred, 5 years", f"at most {money(a['maxTotalIncurred5yr'])}"], ["Loss-control inspection", f"within {a['inspectionWithinMonths']} months"],
             ["Schedule modifier", f"at most {a['maxAbsScheduleMod']:.0%} either way"], ["States", ", ".join(a["statesLicensed"])],
             ["Loss data", "broker loss run agrees with ClaimLedger"], ["Security signals", "none"], ["Validator and extraction", "both passed"]]
    s = g["seniorUwMayBindUpTo"]
    st = [para("Binding Authority Grant", "Title"), para(f"{g['id']} from {seed['carrier']['name']} to Brackwater Specialty Underwriters."),
          para(f"Signed {g['signedAt']} by {g['signedBy']}."), para("A. Risks that may be bound without referral (every rule must hold)", "Heading2"),
          table(rules, [200, 300]), para("B. Referral", "Heading2"),
          para(f"A senior underwriter may approve up to {money(s['maxPremium'])} premium and {money(s['maxTivPerLocation'])} TIV per location. "
               f"Above that: {g['aboveSeniorAuthority']}."), Spacer(1, 18),
          para("For Granite Ferry: /s/ VP Programs        For Brackwater: /s/ Chief Underwriting Officer")]
    build_pdf(p("fixtures", "reference", f"authority-grant-{g['id']}.pdf"), st, "Authority grant")


def main(root):
    init(root); seed = load_seed()
    rating_manual(seed); authority_grant(seed)
    for name, text in TEMPLATES.items():
        write(p("fixtures", "reference", "templates", name), text)
    print("reference: rating manual, authority grant, 3 templates")
