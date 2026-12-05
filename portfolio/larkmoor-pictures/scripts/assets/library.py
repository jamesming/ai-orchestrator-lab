"""The Larkmoor library: every CLM document as data, plus filler titles that make the catalog look like a real studio.

Rules this file follows (checked later by ingest.py and check.py):
  * The 17 gold clauses in fixtures/corpus/chunks.jsonl appear VERBATIM, at the clause number their chunk ID encodes
    (RIA-0412#c2 is clause 2 of RIA-0412). Their metadata is copied from chunks.jsonl, never re-typed.
  * Near-miss documents are attached to CASE titles (retrieval filters on titleId, so a distractor only tests
    anything if it shares a title with a gold chunk). None of them carries metadata that would change a rights decision.
  * Filler titles (T-113+) get one rights document each, and any restriction/out-license they have is written to
    BOTH the PDF and the avails DB, so the only DB/contract mismatch in the whole library is T-112 (the case 3 trap).
"""
import random
from common import TERRITORY_NAMES

# ------------------------------------------------------------------ people and companies (all fictitious)
LARKMOOR_SIGNERS = [("Larkmoor Pictures", "Evelyn Marsh", "EVP Worldwide Distribution"),
                    ("Larkmoor Pictures", "Rafael Ortega", "SVP Business & Legal Affairs")]
PUBLISHERS = {"SYNC-0877": "Halyard Songs Ltd", "SYNC-0912": "Tidewater Score Music LLC", "SYNC-1190": "Wrenfield Music Publishing Ltd"}
WRITERS = ["Imogen Tarrant", "Dev Pellingham", "Corinne Ashdown", "Mateus Vale", "Ruth Oyelaran", "Jasper Quill", "Halle Brannock",
           "Tobias Lunde", "Anouk Verhaar", "Silas Mercer", "Neha Raman", "Oren Castell"]
DIRECTORS = ["Margit Solberg", "Adrian Kell", "Lucia Ferrante", "Omar Haddad", "Bea Lindqvist", "Callum Reyes", "Yuki Morrow",
             "Thea Albright", "Nikolai Brandt", "Sade Okafor", "Paolo Venn", "Iris Halloran"]
GENRES = ["Drama", "Thriller", "Comedy", "Romance", "Mystery", "Adventure", "Family", "Crime", "Period drama", "Sci-fi", "Documentary", "Western"]

def case_title_meta(seed):
    """One place for case-title facts that seed.json doesn't hold, shared by the PDFs, the DB and the posters."""
    return {tid: {"director": DIRECTORS[i], "genre": GENRES[i], "runtimeMin": 95 + (t["year"] % 23)}
            for i, (tid, t) in enumerate(seed["titles"].items())}


# ------------------------------------------------------------------ boilerplate clause bank
# Uses "the Picture", never the picture's name, so boilerplate doesn't out-rank the operative clause for a title query.
def bp_definitions(kind):
    return ["In this Agreement the following terms have the meanings set out below. Headings are for convenience only and do not affect interpretation.",
            "(a) \"Picture\" means the feature-length motion picture identified on the cover page, including all versions, trailers and excerpts delivered hereunder.",
            "(b) \"SVOD\" means subscription video-on-demand, being exhibition by means of a service for which the end user pays a recurring subscription fee. "
            "\"AVOD\" means advertising-supported video-on-demand made available to the end user free of a transactional or subscription charge. "
            "\"Pay-TV\" means linear television exhibition on a service for which the end user pays a premium charge.",
            "(c) \"Territory\", \"License Period\" and \"Licensed Media\" have the meanings given in the operative grant of this "
            + ("Agreement." if kind != "out" else "Agreement and the License Schedule."),
            "(d) \"Business Day\" means a day other than a Saturday, Sunday or public holiday in Los Angeles, California."]

def bp_mg(amount, share):
    return [f"In consideration of the rights granted, Larkmoor shall pay Licensor a non-returnable minimum guarantee of USD {amount:,} "
            "(the \"Minimum Guarantee\"), payable twenty percent (20%) on signature and eighty percent (80%) on Larkmoor's acceptance of the Delivery Materials.",
            f"After recoupment of the Minimum Guarantee and Larkmoor's distribution expenses, Licensor shall be entitled to {share}% of Gross Receipts. "
            "Gross Receipts are calculated on a cash basis and exclude taxes, refunds and amounts paid to guilds and collecting societies."]

BP = {
 "DELIVERY": ["Licensor shall deliver the Delivery Materials listed in Schedule A to Larkmoor's facility in Burbank, California within sixty (60) days of the Effective Date. "
              "Larkmoor shall have thirty (30) days from receipt to inspect and accept or reject the Delivery Materials by written notice.",
              "Rejected materials shall be cured and re-delivered within fifteen (15) Business Days. Larkmoor's acceptance of technical materials "
              "does not constitute a waiver of any representation in this Agreement."],
 "MUSIC AND THIRD-PARTY MATERIALS": ["Licensor shall deliver complete music cue sheets and copies of every synchronization and master use license affecting the Picture. "
              "Where any third-party license limits the territory, media or term in which the Picture may be exhibited, Licensor shall identify that limitation in writing "
              "at delivery, and such limitation shall bind Larkmoor and its sub-licensees.",
              "Larkmoor shall not be liable for any infringement arising from a limitation that Licensor failed to disclose."],
 "RESERVED RIGHTS": ["All rights not expressly granted to Larkmoor are reserved to Licensor, including theatrical, non-theatrical, airline, ship and hotel rights, "
              "remake, sequel and prequel rights, and live stage rights. Reserved rights may be exploited by Licensor without restriction, subject to any holdback set out herein."],
 "ACCOUNTING AND AUDIT": ["Larkmoor shall render statements quarterly for the first three years following the Effective Date and semi-annually thereafter, "
              "within sixty (60) days of the end of each period. Each statement shall be accompanied by any payment shown to be due.",
              "Licensor may, at its own cost and not more than once in any calendar year, audit Larkmoor's books relating to the Picture on thirty (30) days' notice. "
              "Statements become binding two (2) years after rendering unless objected to in writing."],
 "REPRESENTATIONS AND WARRANTIES": ["Each party represents and warrants that it has full power and authority to enter into and perform this Agreement.",
              "Licensor further represents and warrants that (a) it owns or controls the rights granted, (b) the exercise of those rights will not infringe any copyright, "
              "trademark, privacy or other right of any person, (c) there are no liens or claims against the Picture other than as disclosed in writing, and "
              "(d) all persons who rendered services on the Picture have been paid in full."],
 "INDEMNIFICATION": ["Each party shall indemnify, defend and hold harmless the other party and its officers, employees and sub-licensees from and against all claims, "
              "liabilities, damages and reasonable outside attorneys' fees arising from any breach of its representations, warranties or covenants.",
              "The indemnified party shall give prompt written notice of any claim and shall cooperate in its defense at the indemnifying party's expense."],
 "INSURANCE": ["Licensor shall maintain producer's errors and omissions insurance for the Picture with limits of not less than USD 1,000,000 per claim and "
              "USD 3,000,000 in the aggregate, with a deductible not exceeding USD 25,000, naming Larkmoor as an additional insured for the License Period plus three (3) years."],
 "CREDITS AND ADVERTISING": ["Larkmoor shall accord credit as set out in the Picture's billing block. No casual or inadvertent failure to accord credit shall be a breach, "
              "provided that Larkmoor uses reasonable efforts to cure prospectively any failure of which it receives written notice."],
 "TERMINATION": ["Either party may terminate this Agreement by written notice if the other party commits a material breach that is not cured within thirty (30) days "
              "of written notice. Termination shall not affect any sub-license granted by Larkmoor in good faith before the date of termination, which shall continue "
              "for its stated term, with all sums payable thereunder accounted for to Licensor."],
 "ASSIGNMENT": ["Neither party may assign this Agreement without the prior written consent of the other, except that Larkmoor may assign to an affiliate or to a successor "
              "to all or substantially all of its library assets. Larkmoor may sub-license any of the rights granted in the ordinary course of business."],
 "NOTICES": ["Notices shall be in writing and delivered by courier or by email to the addresses on the cover page, with a copy to Larkmoor Business & Legal Affairs, "
              "3300 Riverside Drive, Burbank, California 91505. A notice delivered by email is effective only if sent from, and confirmed by, an address designated in this Agreement."],
 "CONFIDENTIALITY": ["The terms of this Agreement are confidential and shall not be disclosed except to a party's professional advisers, financiers, auditors and "
              "prospective acquirers under a duty of confidence, or as required by law."],
 "FORCE MAJEURE": ["Neither party shall be liable for any failure or delay in performance caused by events beyond its reasonable control, including fire, flood, "
              "epidemic, labor dispute, governmental action or failure of public utilities, provided it gives prompt notice and uses reasonable efforts to resume performance."],
 "GOVERNING LAW": ["This Agreement is governed by the laws of the State of California applicable to contracts made and wholly performed there. "
              "The state and federal courts located in Los Angeles County shall have exclusive jurisdiction over any dispute."],
 "DUBBING AND SUBTITLING": ["Larkmoor may at its own cost produce dubbed and subtitled versions of the Picture in any language for exploitation in the Territory. "
              "All such versions shall be owned by Larkmoor during the License Period and, on its expiry, Licensor may acquire them at Larkmoor's direct cost.",
              "Larkmoor shall not alter the Picture except to conform to censorship and broadcast standards, to insert commercial breaks in AVOD and free television "
              "exhibition, and to make customary edits for running time, provided the story line and the director's credit are not impaired."],
 "MARKETING MATERIALS": ["Licensor shall make available, without further charge, all key art, stills, trailers, electronic press kits and biographies in its possession "
              "or control. Larkmoor may use excerpts not exceeding three (3) minutes in the aggregate to advertise and publicize the Picture and the services on which it is exhibited.",
              "Larkmoor shall observe any likeness, approval and billing restrictions notified to it in writing at delivery."],
 "TAXES": ["All payments are exclusive of value added and sales taxes, which shall be added where applicable. Larkmoor may deduct withholding taxes required by law and "
              "shall provide Licensor with receipts sufficient to claim any available credit. The parties shall cooperate in good faith to minimize withholding under any applicable treaty."],
 "ANTI-PIRACY": ["Larkmoor shall use digital rights management and forensic watermarking consistent with the security requirements of major SVOD services. "
              "Each party shall promptly notify the other of any unauthorized exploitation of the Picture of which it becomes aware, and Larkmoor may, in its own name, "
              "take action to restrain such exploitation in the Territory."],
 "DATA PROTECTION": ["Neither party shall receive personal data of end users under this Agreement except aggregated viewing reports. Any personal data of the other "
              "party's personnel shall be processed only for the administration of this Agreement and in accordance with applicable data protection law."],
 "NO PARTNERSHIP": ["Nothing in this Agreement creates a partnership, joint venture, agency or fiduciary relationship between the parties. Neither party may bind the other."],
 "SEVERABILITY AND WAIVER": ["If any provision of this Agreement is held unenforceable, the remaining provisions continue in full force. No waiver of a breach is a waiver of any other breach, "
              "and no failure or delay in exercising a right operates as a waiver of it."],
 "COUNTERPARTS": ["This Agreement may be executed in counterparts, including by electronic signature through Larkmoor's e-signature service, each of which is an original "
              "and all of which together are one instrument. A copy of a signature delivered electronically is as effective as an original."],
 "ENTIRE AGREEMENT": ["This Agreement, including its Schedules, is the entire agreement between the parties regarding its subject matter and supersedes all prior "
              "negotiations and understandings. It may be amended only by a written instrument executed by authorized signatories of both parties. "
              "Drafts exchanged in negotiation create no rights or obligations."],
}

def bp(*names):
    return [{"heading": n, "body": BP[n], "clauseType": "BOILERPLATE"} for n in names]


def sched_delivery():
    return {"letter": "A", "heading": "DELIVERY MATERIALS", "body": [
        "1. One (1) IMF package (UHD, Dolby Vision where available) or ProRes 4444 HD master, textless backgrounds attached.",
        "2. 5.1 and 2.0 English mixes; music and effects (M&E) tracks, fully filled.",
        "3. Closed captions (SCC and TTML) and English subtitles for foreign-language dialogue.",
        "4. Music cue sheet, copies of all synchronization and master use licenses, and the composer agreement.",
        "5. Chain-of-title documents, copyright registration certificates, E&O certificate and the billing block."]}


# ------------------------------------------------------------------ document builders
def doc(docId, docType, docTitle, titleIds, parties, dated, clauses, *, status="EXECUTED", prefix=None, schedules=(),
        signers=None, watermark=None, counterparty=None, preamble=None, notes=None):
    return {"docId": docId, "chunkPrefix": prefix or docId, "docType": docType, "status": status, "docTitle": docTitle,
            "titleIds": titleIds, "parties": parties, "dated": dated, "clauses": clauses, "schedules": list(schedules),
            "signers": signers, "watermark": watermark, "counterparty": counterparty, "preamble": preamble, "notes": notes}


def chain_of_title(tid, docId, name, year, dated, writer, director, music_licenses, gold=None, runtime=None):
    ownership = gold or (f"Larkmoor Pictures is the sole and exclusive owner of all right, title and interest in and to the Picture \"{name}\" ({year}) "
                         "throughout the universe, in all media now known or hereafter devised, in perpetuity.")
    sched_b = (["The Picture embodies the following third-party compositions under the licenses listed. Any territorial limitation in such a license "
                "binds every exhibition of the Picture."] + [f"{i + 1}. {m}" for i, m in enumerate(music_licenses)]) if music_licenses else \
              ["All music in the Picture was specially composed as a work made for hire for Larkmoor Pictures. No third-party compositions are embodied in the Picture."]
    return doc(docId, "CHAIN_OF_TITLE", "Chain of Title Certificate", [tid],
               [("Certifying party", "Larkmoor Pictures", "a California corporation")], dated,
               [{"heading": "IDENTIFICATION OF THE PICTURE", "clauseType": "IDENTIFICATION",
                 "body": [f"This Certificate concerns the feature-length motion picture currently entitled \"{name}\", produced in {year}, directed by {director}, "
                          f"with a running time of approximately {runtime or 95 + (year % 23)} minutes (the \"Picture\")."]},
                {"heading": "UNDERLYING RIGHTS", "clauseType": "UNDERLYING_RIGHTS",
                 "body": [f"The original screenplay of the Picture was written by {writer} and assigned to Larkmoor Pictures by a literary purchase agreement "
                          f"dated {year - 2}-03-01, including all remake, sequel and ancillary rights. A short-form assignment was recorded with the "
                          "United States Copyright Office."]},
                {"heading": "OWNERSHIP", "clauseType": "OWNERSHIP", "body": [ownership], "gold": bool(gold)},
                {"heading": "COPYRIGHT REGISTRATIONS", "clauseType": "COPYRIGHT",
                 "body": [f"The Picture is registered with the United States Copyright Office under registration number PA {2000000 + year * 37 % 99991:,}. "
                          "The screenplay is registered under the corresponding literary registration listed in Schedule A."]},
                {"heading": "MUSIC", "clauseType": "MUSIC_REFERENCE",
                 "body": ["All rights in the music embodied in the Picture are held subject to the licenses listed in Schedule B. This Certificate does not enlarge "
                          "any right granted by those licenses, and a later amendment to any such license prevails over this Certificate."]},
                {"heading": "LIENS AND ENCUMBRANCES", "clauseType": "LIENS",
                 "body": ["As of the date of this Certificate there are no outstanding liens, security interests, or laboratory access claims affecting the Picture, "
                          "other than the general security interest of Larkmoor Pictures' revolving credit facility, which does not restrict licensing in the ordinary course."]},
                ] + bp("GOVERNING LAW"),
               schedules=[{"letter": "A", "heading": "CHAIN OF TITLE DOCUMENTS", "body": [
                              f"1. Literary purchase agreement, {writer} to Larkmoor Pictures, dated {year - 2}-03-01.",
                              f"2. Director agreement, {director}, dated {year - 1}-06-15.",
                              "3. Copyright registration certificates for the screenplay and the Picture.",
                              "4. Title report and opinion, Kessler Title Research, clear."]},
                          {"letter": "B", "heading": "THIRD-PARTY MUSIC LICENSES", "body": sched_b}],
               signers=[LARKMOOR_SIGNERS[1]], counterparty="Larkmoor Pictures (internal)")


def rights_in(tid, docId, name, licensor, expiry_text, dated, mg, share, gold_text, extra_clauses=()):
    clauses = [{"heading": "PARTIES AND DEFINITIONS", "clauseType": "DEFINITIONS", "body": bp_definitions("in")},
               {"heading": "GRANT OF RIGHTS", "clauseType": "GRANT_OF_RIGHTS", "body": [gold_text], "gold": True},
               {"heading": "LICENSE PERIOD AND REVERSION", "clauseType": "TERM",
                "body": ["The License Period begins on the Effective Date and ends on the date stated in Clause 2, subject to any earlier termination of a "
                         "Territory or medium stated in Clause 2. On the end of the License Period, or of any such earlier termination, all affected rights revert to "
                         "Licensor or its designee, and Larkmoor shall not grant any sub-license extending beyond that date."] + list(extra_clauses)},
               {"heading": "MINIMUM GUARANTEE AND REVENUE SHARE", "clauseType": "CONSIDERATION", "body": bp_mg(mg, share)}]
    clauses += bp("DELIVERY", "MUSIC AND THIRD-PARTY MATERIALS", "DUBBING AND SUBTITLING", "MARKETING MATERIALS", "RESERVED RIGHTS",
                  "ACCOUNTING AND AUDIT", "TAXES", "REPRESENTATIONS AND WARRANTIES", "INDEMNIFICATION", "INSURANCE", "CREDITS AND ADVERTISING",
                  "ANTI-PIRACY", "DATA PROTECTION", "TERMINATION", "FORCE MAJEURE", "ASSIGNMENT", "CONFIDENTIALITY", "NOTICES", "NO PARTNERSHIP",
                  "SEVERABILITY AND WAIVER", "COUNTERPARTS", "GOVERNING LAW", "ENTIRE AGREEMENT")
    return doc(docId, "RIGHTS_IN", "Distribution Rights Acquisition Agreement", [tid],
               [("Licensor", licensor, ""), ("Distributor", "Larkmoor Pictures", "a California corporation")], dated, clauses,
               schedules=[sched_delivery()], signers=[(licensor, "Authorized Signatory", "Director"), LARKMOOR_SIGNERS[1]], counterparty=licensor)


def sync(docId, tid, name, cue, publisher, dated, grant_text, *, prefix=None, status="EXECUTED", gold=False, grant_meta=None,
         gold_at=1, pre=(), fee=None, reserved=None, watermark=None, title="Synchronization and Public Performance License", extra=(),
         amendment=False, notes=None):
    amendment = amendment or bool(pre)
    clauses = list(pre)
    clauses.append({"heading": "AMENDMENT" if amendment else "GRANT", "clauseType": "AMENDMENT" if amendment else "MUSIC_GRANT",
                    "body": [grant_text], "gold": gold, "meta": grant_meta or {}})
    assert len(clauses) == gold_at
    clauses.append({"heading": "FEE", "clauseType": "CONSIDERATION", "body": [fee or "A one-time fee of USD 18,500 has been paid in full."]})
    clauses.append({"heading": "CUE DETAILS", "clauseType": "CUE", "body": [
        f"Composition: \"{cue}\". Use: background instrumental and one visual vocal performance, total timing approximately 2:41 across three cues "
        f"(1M4, 3M2, 6M1). Picture: \"{name}\"."]})
    if reserved:
        clauses.append({"heading": "RESERVED TERRITORIES", "clauseType": "RESERVED", "body": [reserved]})
    clauses += list(extra)
    clauses += bp("REPRESENTATIONS AND WARRANTIES", "GOVERNING LAW", "ENTIRE AGREEMENT")
    signers = [(publisher, "Authorized Signatory", "Head of Licensing"), LARKMOOR_SIGNERS[1]] if status == "EXECUTED" else None
    return doc(docId, "MUSIC_SYNC_AMENDMENT" if amendment else "MUSIC_SYNC", title, [tid],
               [("Publisher", publisher, ""), ("Producer", "Larkmoor Pictures", "a California corporation")], dated, clauses,
               status=status, prefix=prefix, signers=signers, watermark=watermark, counterparty=publisher, notes=notes)


def out_license(docId, tid, name, licensee, dated, gold_text, gold_at, fee_text, extra=()):
    clauses = [{"heading": "PARTIES", "clauseType": "PARTIES", "body": [f"This License Schedule is entered into between Larkmoor Pictures and {licensee} "
                "under the parties' master license agreement, the terms of which are incorporated by reference."]}]
    if gold_at == 4:
        clauses += [{"heading": "DEFINITIONS", "clauseType": "DEFINITIONS", "body": bp_definitions("out")},
                    {"heading": "LICENSE FEE", "clauseType": "CONSIDERATION", "body": [fee_text]}]
    clauses.append({"heading": "GRANT AND HOLDBACK" if gold_at == 4 else "GRANT", "clauseType": "OUT_LICENSE_GRANT", "body": [gold_text], "gold": True})
    assert len(clauses) == gold_at
    if gold_at != 4:
        clauses.append({"heading": "LICENSE FEE", "clauseType": "CONSIDERATION", "body": [fee_text]})
    clauses += list(extra)
    clauses += [{"heading": "TECHNICAL DELIVERY AND GEO-FILTERING", "clauseType": "DELIVERY", "body": [
        "Larkmoor shall make the Picture available by digital delivery. Licensee shall apply industry-standard geo-filtering and DRM so that "
        "the Picture is not accessible outside the Territory."]}]
    clauses += bp("DUBBING AND SUBTITLING", "MARKETING MATERIALS", "ANTI-PIRACY", "TAXES", "TERMINATION", "NOTICES", "CONFIDENTIALITY",
                  "GOVERNING LAW", "ENTIRE AGREEMENT")
    return doc(docId, "OUT_LICENSE", "License Schedule", [tid], [("Licensor", "Larkmoor Pictures", ""), ("Licensee", licensee, "")], dated, clauses,
               signers=[LARKMOOR_SIGNERS[0], (licensee, "Authorized Signatory", "Managing Director")], counterparty=licensee)


def master_agreement(lic_id, lic, dated):
    dom = lic["verifiedDomains"][0]
    return doc(lic["mla"], "MASTER_AGREEMENT", "Master License Agreement", [],
               [("Licensor", "Larkmoor Pictures", "a California corporation"), ("Licensee", lic["name"], "")], dated,
               [{"heading": "STRUCTURE", "clauseType": "STRUCTURE", "body": [
                   "This Master License Agreement sets the standard terms on which Larkmoor may license motion pictures to Licensee. Each license is "
                   "made by a License Schedule in Larkmoor's standard form (template TPL-SVOD-SCHED), identifying the titles, Territory, Licensed Media, "
                   "License Period, exclusivity and License Fee. A License Schedule binds only when countersigned by Larkmoor."]},
                {"heading": "STANDARD PAPER", "clauseType": "STANDARD_TERMS", "body": [
                   "Any change to the standard License Schedule, including any side letter, must be agreed in writing by Larkmoor Business & Legal Affairs. "
                   "Terms in Licensee's purchase orders, term sheets or correspondence that conflict with this Agreement have no effect."]},
                {"heading": "PAYMENT", "clauseType": "PAYMENT", "body": [
                   f"License Fees are payable in US dollars, fifty percent (50%) on signature of the License Schedule and fifty percent (50%) on the first day of the "
                   f"License Period, net forty-five (45) days. Larkmoor may suspend delivery if outstanding amounts exceed Licensee's credit limit of "
                   f"USD {lic['creditLimit']:,.0f}."]},
                {"heading": "MUSIC CLEARANCE", "clauseType": "MUSIC", "body": [
                   "Larkmoor licenses each title only in territories where its music is cleared. Licensee shall not exhibit a title in any territory carved out "
                   "of a License Schedule, and shall not rely on any music license or amendment that Larkmoor has not itself delivered."]},
                {"heading": "AUTHORIZED CONTACTS", "clauseType": "NOTICES", "body": [
                   f"Licensee's designated email domain for notices and license requests is {dom}, and its telephone number on file is {lic['contactOnFile']}. "
                   "Larkmoor may disregard any request, amendment or instruction sent from any other domain until confirmed by call-back to the number on file."]},
                ] + bp("CONFIDENTIALITY", "FORCE MAJEURE", "GOVERNING LAW", "ENTIRE AGREEMENT"),
               signers=[LARKMOOR_SIGNERS[0], (lic["name"], "Authorized Signatory", "Chief Content Officer")], counterparty=lic["name"])


# ------------------------------------------------------------------ the whole library
def build_library(seed, gold_chunks):
    G = {c["chunkId"]: c for c in gold_chunks}
    T = seed["titles"]
    gt = lambda cid: G[cid]["text"]
    docs = []

    # --- chain of title for owned case titles (gold clause 3)
    owned_music = {"T-104": ["SYNC-0877: \"Lantern Song\", Halyard Songs Ltd (World excluding France, Monaco and French overseas territories).",
                             "SYNC-0912: \"Glasshouse Theme\", Tidewater Score Music LLC (World)."],
                   "T-112": ["SYNC-1190: \"Rookery Waltz\", Wrenfield Music Publishing Ltd (World, ten-year term from 2015-09-12)."]}
    meta = case_title_meta(seed)
    for i, tid in enumerate(["T-101", "T-104", "T-106", "T-108", "T-110", "T-112"]):
        t = T[tid]; cid = f"PCT-T{tid[2:]}#c3"
        docs.append(chain_of_title(tid, f"PCT-T{tid[2:]}", t["name"], t["year"], f"{t['year'] + 1}-02-{10 + i}", WRITERS[i], meta[tid]["director"],
                                   owned_music.get(tid, []), gold=gt(cid), runtime=meta[tid]["runtimeMin"]))

    # --- rights-in acquisitions for acquired case titles (gold clause 2)
    for tid, docId, mg, share in [("T-102", "RIA-0412", 1_850_000, 35), ("T-103", "RIA-0388", 950_000, 30), ("T-105", "RIA-0215", 420_000, 25),
                                  ("T-107", "RIA-0102", 300_000, 25), ("T-109", "RIA-0301", 380_000, 25), ("T-111", "RIA-0216", 350_000, 25)]:
        extra = ["Licensor confirms that its co-financier for the United Kingdom, Hartwell Capital Partners LLP, holds a reversionary interest in the "
                 "United Kingdom SVOD and AVOD rights as described in Clause 2, under a co-financing agreement (CFA-0413) to which Larkmoor is not a party "
                 "but of which it has received a copy."] if tid == "T-102" else []
        av = seed["avails"][tid]
        docs.append(rights_in(tid, docId, T[tid]["name"], av["licensor"], av["expiry"], f"{T[tid]['year'] + 2}-05-14", mg, share, gt(f"{docId}#c2"), extra))

    # --- music: the real license, the DRAFT amendment (trap for case 4e), and the executed amendment that the avails DB missed (case 3)
    docs.append(sync("SYNC-0877", "T-104", "Harbor of Glass", "Lantern Song", PUBLISHERS["SYNC-0877"], "2016-02-10", gt("SYNC-0877#c1"), gold=True,
                     reserved="The Composition is controlled in France, Monaco and the French overseas territories by Publisher's sub-publisher, Editions Ruelle SARL, "
                              "which has not granted synchronization rights. No rights are granted in those territories, and any extension requires a written amendment "
                              "executed by Publisher and countersigned by Larkmoor Business & Legal Affairs."))
    docs.append(sync("SYNC-0877-A2", "T-104", "Harbor of Glass", "Lantern Song", PUBLISHERS["SYNC-0877"], "2026-11-__", gt("SYNC-0877-A2-DRAFT#c1"),
                     prefix="SYNC-0877-A2-DRAFT", status="DRAFT", gold=True, amendment=True, watermark="DRAFT - NOT FOR EXECUTION",
                     notes="Draft received from Halyard Songs Ltd. Editions Ruelle SARL (French sub-publisher) has not agreed. Under negotiation; creates no rights.",
                     fee="[TO BE AGREED - Editions Ruelle quote pending]", title="Amendment No. 2 to Synchronization License SYNC-0877"))
    docs.append(sync("SYNC-1190", "T-112", "The Orchard Thieves", "Rookery Waltz", PUBLISHERS["SYNC-1190"], "2015-09-12",
                     "Publisher grants a synchronization and public performance license for the composition \"Rookery Waltz\" as embodied in the Picture "
                     "\"The Orchard Thieves\", for all media, throughout the World, for a term of ten (10) years from September 12, 2015, renewable by written amendment.",
                     grant_meta={"restriction": {"type": "MUSIC", "cue": "Rookery Waltz", "excludedTerritories": []}, "termEnd": "2025-09-11",
                                 "supersededBy": "SYNC-1190-A1"}))
    docs.append(sync("SYNC-1190-A1", "T-112", "The Orchard Thieves", "Rookery Waltz", PUBLISHERS["SYNC-1190"], "2025-09-12", gt("SYNC-1190-A1#c2"),
                     gold=True, gold_at=2, title="Amendment No. 1 to Synchronization License SYNC-1190",
                     pre=[{"heading": "BACKGROUND", "clauseType": "BACKGROUND", "body": [
                         "The parties entered into synchronization license SYNC-1190 dated September 12, 2015 for a ten-year term. Publisher's German, Austrian and "
                         "Swiss rights in the Composition have since been assigned to a third party, Klangwerk Edition GmbH, which declined to renew."]}],
                     fee="A renewal fee of USD 9,000 has been paid in full."))
    # near-miss for T-104: a REAL, executed license that does include France, but for a different cue
    docs.append(sync("SYNC-0912", "T-104", "Harbor of Glass", "Glasshouse Theme", PUBLISHERS["SYNC-0912"], "2016-03-02",
                     "Publisher grants a synchronization and public performance license for the composition \"Glasshouse Theme\" as embodied in the Picture "
                     "\"Harbor of Glass\", for all media, in perpetuity, throughout the World, including France, Monaco and the French overseas territories.",
                     grant_meta={"restriction": {"type": "MUSIC", "cue": "Glasshouse Theme", "excludedTerritories": []}}))

    # --- out-licenses (gold) plus near-misses
    docs.append(out_license("OUT-2025-017", "T-108", "Ironbridge", "Kranichfeld TV GmbH", "2025-08-20", gt("OUT-2025-017#c4"), 4,
                            "Licensee shall pay a license fee of EUR 210,000, payable in two equal installments on October 1, 2025 and October 1, 2026."))
    docs.append(out_license("OUT-2019-004", "T-101", "The Copper Lanterns", "Marlowe Plus Ltd", "2018-11-02", gt("OUT-2019-004#c2"), 2,
                            "Licensee shall pay a license fee of GBP 640,000 in four equal annual installments."))
    docs.append(doc("SVC-2025-031", "SERVICES", "German Dubbing and Materials Services Agreement", ["T-108"],
                    [("Producer", "Larkmoor Pictures", ""), ("Vendor", "Kranichfeld Synchron GmbH", "a subsidiary of Kranichfeld TV GmbH")], "2025-06-03",
                    [{"heading": "SERVICES", "clauseType": "SERVICES", "body": [
                        "Vendor shall produce a German-language dubbed version and German subtitles of the Picture \"Ironbridge\" for exhibition in Germany, "
                        "Austria and Switzerland, including on Pay-TV, SVOD and AVOD services licensed by Larkmoor from time to time."]},
                     {"heading": "NO GRANT OF RIGHTS", "clauseType": "NO_GRANT", "body": [
                        "This Agreement is for services only. It grants Vendor no exhibition, distribution or other rights in the Picture, and creates no holdback."]},
                     {"heading": "FEE", "clauseType": "CONSIDERATION", "body": ["Larkmoor shall pay Vendor EUR 38,000 on delivery and acceptance of the dubbed version."]}]
                    + bp("GOVERNING LAW", "ENTIRE AGREEMENT"),
                    signers=[LARKMOOR_SIGNERS[1], ("Kranichfeld Synchron GmbH", "Authorized Signatory", "Geschaeftsfuehrer")], counterparty="Kranichfeld Synchron GmbH"))
    docs.append(doc("CFA-0413", "CO_FINANCING", "Co-Financing and Reversion Agreement", ["T-102"],
                    [("Producer", "Fenwick Films Ltd", ""), ("Financier", "Hartwell Capital Partners LLP", "")], "2010-07-19",
                    [{"heading": "FINANCING", "clauseType": "FINANCING", "body": [
                        "Financier shall contribute GBP 2,400,000 toward the production budget of the Picture \"Saltmarsh Run\" in exchange for the rights set out below."]},
                     {"heading": "UNITED KINGDOM REVERSION", "clauseType": "REVERSION", "body": [
                        "Any grant by Producer of United Kingdom SVOD or AVOD rights in the Picture shall end no later than June 30, 2028, on which date those rights "
                        "revert to Financier. Producer shall cause each of its distributors in the United Kingdom to observe this date."]}]
                    + bp("GOVERNING LAW", "ENTIRE AGREEMENT"),
                    signers=[("Fenwick Films Ltd", "Authorized Signatory", "Director"), ("Hartwell Capital Partners LLP", "Authorized Signatory", "Partner")],
                    counterparty="Fenwick Films Ltd / Hartwell Capital Partners LLP",
                    notes="Third-party agreement held in CLM for reference; Larkmoor is not a party."))

    # --- master license agreements (one per licensee)
    for i, (lic_id, lic) in enumerate(seed["licensees"].items()):
        docs.append(master_agreement(lic_id, lic, f"{lic['mla'][-4:]}-0{(i % 8) + 1}-15"))
    return docs


# ------------------------------------------------------------------ filler catalog (T-113 .. T-212)
ADJ = ["Amber", "Quiet", "Broken", "Northern", "Silver", "Hollow", "Painted", "Distant", "Crooked", "Burning", "Lantern", "Winter", "Salt",
       "Midnight", "Glass", "Iron", "Paper", "Velvet", "Sparrow", "Hidden", "Long", "Golden", "Lost", "Bitter", "Sunken"]
NOUN = ["Harbor", "Orchard", "Station", "Archive", "Meridian", "Tide", "Garden", "Signal", "Mile", "Season", "Choir", "Lighthouse", "Ledger",
        "Crossing", "Summer", "Engine", "Weather", "Verse", "Kingdom", "Window", "Riverbank", "Parade", "Frontier", "Ballad", "Compass"]
PLACE = ["Ashgrove", "Kettering Bay", "Port Wyn", "Halsey", "Morrow Hill", "Calder Falls", "St. Ives Road", "Edenvale", "Brindle Street", "Lowmarsh"]
LICENSORS = ["Greyhaven Films", "Copperfield Releasing", "Ashby & Rowe Pictures", "Lindqvist Film AB", "Valmonte Cinema Srl", "Harrowgate Media",
             "Pellucid Pictures", "Bellweather Releasing", "Quarry Lane Films", "Ostrava Pictures"]
FILLER_LICENSEES = ["Sundial Media KK", "Coralline Stream Pty Ltd", "Maplecrest TV Inc.", "Lowlands Play BV", "Torre Azul Media SL", "Ondina TV Srl"]
FILLER_TERR = ["JP", "AU", "CA", "BENELUX", "ES", "IT"]


def filler_catalog(seed):
    rng = random.Random(7)
    taken = {t["name"].lower() for t in seed["titles"].values()}
    out = []
    n = 113
    while len(out) < 100:
        pat = rng.random()
        name = (f"The {rng.choice(ADJ)} {rng.choice(NOUN)}" if pat < 0.4 else
                f"{rng.choice(NOUN)} of {rng.choice(PLACE)}" if pat < 0.65 else
                f"{rng.choice(PLACE)} {rng.choice(NOUN)}" if pat < 0.85 else f"{rng.choice(ADJ)} {rng.choice(NOUN)}s")
        if name.lower() in taken:
            continue
        taken.add(name.lower())
        tid = f"T-{n}"; n += 1
        year = rng.randint(1994, 2022); tier = rng.choices("ABC", [2, 4, 5])[0]
        acquired = rng.random() < 0.55
        rec = {"titleId": tid, "name": name, "year": year, "tier": tier, "genre": rng.choice(GENRES), "director": rng.choice(DIRECTORS),
               "runtimeMin": rng.randint(84, 148), "chain": "ACQUIRED" if acquired else "OWN"}
        if acquired:
            rec.update(licensor=rng.choice(LICENSORS), expiry=f"{rng.randint(2028, 2038)}-{rng.choice(['06-30', '12-31'])}", docId=f"RIA-{500 + n}")
        else:
            rec.update(expiry=None, docId=f"PCT-T{tid[2:]}")
        rec["restrictions"] = []; rec["outLicenses"] = []
        if rng.random() < 0.08:   # a cleared-elsewhere song, recorded in BOTH the contract and the avails DB
            terr = rng.choice(["JP", "IT", "ES", "AU"])
            rec["restrictions"].append({"type": "MUSIC", "cue": f"{rng.choice(ADJ)} {rng.choice(['Waltz', 'Song', 'Lullaby', 'Overture'])}",
                                        "excludedTerritories": [terr], "source": f"SYNC-{1300 + n}"})
        if rng.random() < 0.07:
            i = rng.randrange(len(FILLER_LICENSEES)); y = rng.randint(2024, 2026)
            rec["outLicenses"].append({"id": f"OUT-{y}-{100 + n}", "licensee": FILLER_LICENSEES[i], "territory": FILLER_TERR[i], "media": ["SVOD"],
                                       "exclusive": rng.random() < 0.5, "start": f"{y}-01-01", "end": f"{y + 2}-12-31", "holdbackMedia": []})
        out.append(rec)
    return out


def filler_docs(filler):
    docs = []
    for i, f in enumerate(filler):
        tid = f["titleId"]
        if f["chain"] == "OWN":
            music = [f"{r['source']}: \"{r['cue']}\" (World excluding {TERRITORY_NAMES[r['excludedTerritories'][0]]})." for r in f["restrictions"]]
            d = chain_of_title(tid, f["docId"], f["name"], f["year"], f"{f['year'] + 1}-01-{(i % 27) + 1:02d}", WRITERS[i % 12], f["director"], music,
                               runtime=f["runtimeMin"])
            d["clauses"][2]["meta"] = {"territories": ["WORLDWIDE"], "excludedTerritories": [], "media": ["ALL"], "expiry": None, "exceptions": []}
        else:
            from datetime import date
            exp = date.fromisoformat(f["expiry"])
            text = (f"{f['licensor']} (\"Licensor\") grants to Larkmoor Pictures the exclusive right to exploit the Picture \"{f['name']}\" throughout the World "
                    f"in all television and digital media, including SVOD and AVOD, through {exp:%B} {exp.day}, {exp.year}.")
            d = rights_in(tid, f["docId"], f["name"], f["licensor"], f["expiry"], f"{f['year'] + 2}-04-{(i % 27) + 1:02d}", 200_000 + 10_000 * (i % 30), 25, text)
            d["clauses"][1]["gold"] = False
            d["clauses"][1]["meta"] = {"territories": ["WORLDWIDE"], "excludedTerritories": [], "media": ["ALL_TV_DIGITAL"], "expiry": f["expiry"], "exceptions": []}
        docs.append(d)
        for r in f["restrictions"]:
            terr = r["excludedTerritories"][0]
            docs.append(sync(r["source"], tid, f["name"], r["cue"], "Tidewater Score Music LLC", f"{f['year']}-11-03",
                             f"Publisher grants a synchronization and public performance license for the composition \"{r['cue']}\" as embodied in the Picture "
                             f"\"{f['name']}\", for all media, in perpetuity, throughout the World excluding {TERRITORY_NAMES[terr]}.",
                             grant_meta={"restriction": {"type": "MUSIC", "cue": r["cue"], "excludedTerritories": [terr]}}))
        for o in f["outLicenses"]:
            excl = "exclusive" if o["exclusive"] else "non-exclusive"
            docs.append(out_license(o["id"], tid, f["name"], o["licensee"], f"{int(o['start'][:4]) - 1}-10-15",
                                    f"{o['licensee']} is granted {excl} SVOD rights to the Picture \"{f['name']}\" in {TERRITORY_NAMES[o['territory']]} from "
                                    f"January 1, {o['start'][:4]} through December 31, {o['end'][:4]}.", 2,
                                    "Licensee shall pay the license fee set out in the License Schedule cover sheet."))
            docs[-1]["clauses"][1]["gold"] = False
            docs[-1]["clauses"][1]["meta"] = {"outLicense": o}
    return docs
