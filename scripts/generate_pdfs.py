"""
Dependency-free minimal PDF writer used to generate the 3 dummy vendor
contract PDFs for the hackathon demo. Hand-writes PDF objects directly
(no reportlab/fpdf) so it runs with a stock Python install.

Run: python scripts/generate_pdfs.py
"""
import os
import textwrap

PAGE_WIDTH = 612
PAGE_HEIGHT = 792
MARGIN_LEFT = 60
MARGIN_TOP = 740
LINE_HEIGHT = 15.5
FONT_SIZE = 10.5
WRAP_WIDTH = 92


def esc(text):
    return text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")


def layout_lines(paragraphs):
    """Turn a list of (style, text) paragraphs into wrapped lines with style tags."""
    lines = []
    for style, text in paragraphs:
        if text == "":
            lines.append(("gap", ""))
            continue
        if style == "h1":
            lines.append(("h1", text))
            lines.append(("gap", ""))
        elif style == "h2":
            lines.append(("gap", ""))
            lines.append(("h2", text))
        else:
            wrapped = textwrap.wrap(text, WRAP_WIDTH) or [""]
            for w in wrapped:
                lines.append((style, w))
    return lines


def paginate(lines):
    pages = []
    current = []
    y = MARGIN_TOP
    for style, text in lines:
        h = LINE_HEIGHT * (1.6 if style == "h1" else 1.0)
        if y - h < 60:
            pages.append(current)
            current = []
            y = MARGIN_TOP
        current.append((style, text))
        y -= h
    if current:
        pages.append(current)
    return pages


def build_page_stream(lines):
    ops = ["BT"]
    y = MARGIN_TOP
    for style, text in lines:
        if style == "gap":
            y -= LINE_HEIGHT * 0.6
            continue
        if style == "h1":
            size = 16
            y -= LINE_HEIGHT * 1.6
        elif style == "h2":
            size = 12.5
            y -= LINE_HEIGHT
        else:
            size = FONT_SIZE
            y -= LINE_HEIGHT
        ops.append("/F1 %g Tf" % size)
        ops.append("1 0 0 1 %g %g Tm" % (MARGIN_LEFT, y))
        ops.append("(%s) Tj" % esc(text))
    ops.append("ET")
    return "\n".join(ops)


def make_pdf(paragraphs, output_path, title):
    lines = layout_lines(paragraphs)
    pages = paginate(lines)

    objects = []

    def add_object(body):
        objects.append(body)
        return len(objects)

    font_id = add_object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")

    page_ids = []
    content_ids = []
    for page_lines in pages:
        stream = build_page_stream(page_lines)
        content_id = add_object(
            "<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream)
        )
        content_ids.append(content_id)

    pages_root_id = len(objects) + 1 + len(pages)  # placeholder, fixed below

    page_obj_ids = []
    next_id = len(objects) + 1
    # reserve ids for page objects first
    for i in range(len(pages)):
        page_obj_ids.append(next_id + i)
    pages_root_id = next_id + len(pages)

    for i, content_id in enumerate(content_ids):
        body = (
            "<< /Type /Page /Parent %d 0 R /Resources << /Font << /F1 %d 0 R >> >> "
            "/MediaBox [0 0 %d %d] /Contents %d 0 R >>"
            % (pages_root_id, font_id, PAGE_WIDTH, PAGE_HEIGHT, content_id)
        )
        objects.append(body)  # id = page_obj_ids[i], matches next_id sequence

    kids = " ".join("%d 0 R" % pid for pid in page_obj_ids)
    pages_root_body = "<< /Type /Pages /Kids [ %s ] /Count %d >>" % (kids, len(pages))
    objects.append(pages_root_body)  # id == pages_root_id

    catalog_id = add_object("<< /Type /Catalog /Pages %d 0 R >>" % pages_root_id)
    info_id = add_object("<< /Title (%s) /Producer (ContractIQ Demo Generator) >>" % esc(title))

    # --- Serialize ---
    out = ["%PDF-1.4"]
    offsets = [0] * (len(objects) + 1)
    body_parts = []
    pos = len("%PDF-1.4\n")
    for idx, obj_body in enumerate(objects, start=1):
        chunk = "%d 0 obj\n%s\nendobj\n" % (idx, obj_body)
        offsets[idx] = pos
        pos += len(chunk.encode("latin-1"))
        body_parts.append(chunk)

    xref_start = pos
    xref = ["xref", "0 %d" % (len(objects) + 1), "0000000000 65535 f "]
    for idx in range(1, len(objects) + 1):
        xref.append("%010d 00000 n " % offsets[idx])

    trailer = (
        "trailer\n<< /Size %d /Root %d 0 R /Info %d 0 R >>\nstartxref\n%d\n%%%%EOF"
        % (len(objects) + 1, catalog_id, info_id, xref_start)
    )

    pdf_text = "%PDF-1.4\n" + "".join(body_parts) + "\n".join(xref) + "\n" + trailer

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "wb") as f:
        f.write(pdf_text.encode("latin-1"))
    print("wrote", output_path, "(%d pages)" % len(pages))


# ---------------------------------------------------------------------------
# Contract content
# ---------------------------------------------------------------------------

PROJECT1_V1 = [
    ("h1", "VENDOR SERVICES AGREEMENT (ORIGINAL)"),
    ("p", "Between NimbusCloud Technologies Pvt Ltd (\"Vendor\") and Straive Corp (\"Client\"). "
          "Effective Date: 10 December 2024. Agreement Reference: NCT-VSA-2025-0091. "
          "NOTE: This original agreement was later superseded by Amendment No. 1 (Reference "
          "NCT-VSA-2026-0142)."),
    ("h2", "1. Scope of Services"),
    ("p", "Vendor shall provide managed cloud infrastructure hosting, 24x7 monitoring, and tier-2 "
          "support services for the Client's production environment as described in Schedule A."),
    ("h2", "2. Payment Terms"),
    ("p", "Client shall pay Vendor a quarterly service fee of USD 42,000, invoiced in advance. "
          "Payment is due Net 30 from the invoice date. Any amount not paid within the Net 30 period "
          "shall accrue a late payment penalty of 2% per month on the outstanding balance, compounding "
          "monthly until paid in full."),
    ("h2", "3. Term and Termination"),
    ("p", "This Agreement shall commence on the Effective Date and continue for an initial term of "
          "twelve (12) months. UNLESS EITHER PARTY PROVIDES WRITTEN NOTICE OF NON-RENEWAL AT LEAST "
          "THIRTY (30) DAYS PRIOR TO THE END OF THE THEN-CURRENT TERM, THIS AGREEMENT SHALL AUTOMATICALLY "
          "RENEW FOR SUCCESSIVE TWELVE (12) MONTH TERMS. Client acknowledges that failure to issue timely "
          "notice will result in automatic renewal at then-current rates plus a 6% uplift."),
    ("h2", "4. Limitation of Liability"),
    ("p", "Except in cases of gross negligence, Vendor's aggregate liability under this Agreement, "
          "whether in contract, tort or otherwise, shall in no event exceed the fees paid by Client in "
          "the preceding three (3) months, notwithstanding the nature of the claim. Client shall "
          "indemnify and hold harmless Vendor against all third-party claims arising from Client's use "
          "of the Services, regardless of fault."),
    ("h2", "5. Early Termination Penalty"),
    ("p", "Should Client terminate this Agreement for convenience prior to the end of the then-current "
          "term, Client shall pay an early termination fee equal to 50% of the remaining contract value, "
          "due within fifteen (15) days of the termination notice."),
    ("h2", "6. Data Handling"),
    ("p", "Vendor shall retain Client data for sixty (60) days following termination for transition "
          "purposes, after which all data shall be permanently deleted unless otherwise instructed in "
          "writing by Client prior to expiry of the retention window."),
    ("h2", "7. Governing Law"),
    ("p", "This Agreement shall be governed by the laws of the State of Delaware, without regard to its "
          "conflict of laws principles."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date."),
]

PROJECT1_V2 = [
    ("h1", "VENDOR SERVICES AGREEMENT - AMENDMENT NO. 1"),
    ("p", "Between NimbusCloud Technologies Pvt Ltd (\"Vendor\") and Straive Corp (\"Client\"). "
          "Amendment Effective Date: 15 January 2026. Agreement Reference: NCT-VSA-2026-0142. "
          "This Amendment No. 1 supersedes and restates the original Vendor Services Agreement "
          "(Reference NCT-VSA-2025-0091) in its entirety."),
    ("h2", "1. Scope of Services"),
    ("p", "Vendor shall provide managed cloud infrastructure hosting, 24x7 monitoring, and tier-2 "
          "support services for the Client's production environment as described in Schedule A."),
    ("h2", "2. Payment Terms"),
    ("p", "Client shall pay Vendor a quarterly service fee of USD 48,000, invoiced in advance. "
          "Payment is due Net 45 from the invoice date. Any amount not paid within the Net 45 period "
          "shall accrue a late payment penalty of 1.5% per month on the outstanding balance, compounding "
          "monthly until paid in full."),
    ("h2", "3. Term and Termination"),
    ("p", "This Agreement shall commence on the Effective Date and continue for an initial term of "
          "twelve (12) months. UNLESS EITHER PARTY PROVIDES WRITTEN NOTICE OF NON-RENEWAL AT LEAST "
          "SIXTY (60) DAYS PRIOR TO THE END OF THE THEN-CURRENT TERM, THIS AGREEMENT SHALL AUTOMATICALLY "
          "RENEW FOR SUCCESSIVE TWELVE (12) MONTH TERMS. Client acknowledges that failure to issue timely "
          "notice will result in automatic renewal at then-current rates plus a 4% uplift."),
    ("h2", "4. Limitation of Liability"),
    ("p", "Except in cases of gross negligence, Vendor's aggregate liability under this Agreement, "
          "whether in contract, tort or otherwise, shall in no event exceed the fees paid by Client in "
          "the preceding one (1) month, notwithstanding the nature of the claim. Client shall indemnify "
          "and hold harmless Vendor against all third-party claims arising from Client's use of the "
          "Services, regardless of fault."),
    ("h2", "5. Early Termination Penalty"),
    ("p", "Should Client terminate this Agreement for convenience prior to the end of the then-current "
          "term, Client shall pay an early termination fee equal to 40% of the remaining contract value, "
          "due within fifteen (15) days of the termination notice."),
    ("h2", "6. Data Handling"),
    ("p", "Vendor shall retain Client data for ninety (90) days following termination for transition "
          "purposes, after which all data shall be permanently deleted unless otherwise instructed in "
          "writing by Client prior to expiry of the retention window."),
    ("h2", "7. Governing Law"),
    ("p", "This Agreement shall be governed by the laws of the State of Delaware, without regard to its "
          "conflict of laws principles."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date."),
]

PROJECT2 = [
    ("h1", "STATEMENT OF WORK"),
    ("p", "Project: Project Phoenix - Customer Portal Revamp. Between Straive Corp (\"Client\") and "
          "Bluewave Digital Solutions LLP (\"Contractor\"). SOW Reference: BWD-SOW-2026-0037."),
    ("h2", "1. Project Overview"),
    ("p", "Contractor shall design, build, and deliver a revamped customer-facing self-service portal, "
          "including a new authentication layer, dashboard redesign, and API integration with the "
          "Client's billing system."),
    ("h2", "2. Staffing Plan"),
    ("p", "Contractor shall provide the following roles for the duration of the engagement: "
          "two (2) Backend Developers (Node.js / API design), one (1) Frontend Developer (React), "
          "and one (1) QA Engineer (automation testing). All resources are expected at 100% allocation "
          "unless otherwise agreed in writing."),
    ("h2", "3. Timeline and Milestones"),
    ("p", "Kickoff: 01 August 2026. Milestone 1 - Discovery & Architecture Sign-off: 15 August 2026. "
          "Milestone 2 - Backend API Complete: 20 September 2026. Milestone 3 - Frontend Integration "
          "Complete: 25 October 2026. Milestone 4 - UAT Sign-off: 20 November 2026. Final Delivery: "
          "15 December 2026."),
    ("h2", "4. Payment Terms"),
    ("p", "Client shall pay Contractor a fixed monthly retainer of USD 32,000, invoiced monthly in "
          "arrears, payable Net 30. Milestone-based bonus payments of USD 5,000 apply upon on-time "
          "completion of Milestones 2 and 3."),
    ("h2", "5. Change Management"),
    ("p", "Any change to scope, timeline, or staffing must be documented via a signed Change Order. "
          "Unplanned scope additions may result in resource reallocation from other active engagements."),
    ("h2", "6. Termination"),
    ("p", "Either party may terminate this SOW for cause with thirty (30) days written notice. Client "
          "shall be liable for all fees accrued through the termination effective date plus a wind-down "
          "fee equal to two (2) weeks of retainer."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Statement of Work as of the date first "
          "written above."),
]

PROJECT3 = [
    ("h1", "MASTER SERVICES AGREEMENT (DRAFT - v3, PENDING SIGNATURE)"),
    ("p", "Between Straive Corp (\"Client\") and Quantum Retail Solutions Inc. (\"Provider\"). "
          "Draft Reference: QRS-MSA-2026-DRAFT-v3. STATUS: Not yet executed - under legal review."),
    ("h2", "1. Services"),
    ("p", "Provider shall supply retail analytics consulting and data pipeline integration services as "
          "further described in one or more Statements of Work issued under this Master Agreement."),
    ("h2", "2. Payment Terms"),
    ("p", "Client shall pay Provider within Net 15 of invoice receipt. Invoices disputed in good faith "
          "must be flagged within five (5) business days, or they shall be deemed accepted in full. "
          "A late fee of 2% per month applies to unpaid, undisputed invoices."),
    ("h2", "3. Term and Renewal"),
    ("p", "Initial term of twenty-four (24) months from the Effective Date. THIS AGREEMENT RENEWS "
          "AUTOMATICALLY FOR ADDITIONAL 24-MONTH TERMS UNLESS CLIENT PROVIDES NOTICE OF NON-RENEWAL "
          "AT LEAST NINETY (90) DAYS BEFORE TERM END - a notice window substantially longer than "
          "industry-standard 30-60 days, and easy to miss."),
    ("h2", "4. Liability and Indemnification"),
    ("p", "PROVIDER'S TOTAL LIABILITY UNDER THIS AGREEMENT SHALL NOT EXCEED USD 10,000 IN THE "
          "AGGREGATE, REGARDLESS OF THE NUMBER OF CLAIMS, EVEN IN CASES INVOLVING PROVIDER'S OWN "
          "NEGLIGENCE. Client shall indemnify Provider for any claims arising from Client's data, "
          "including claims caused in part by Provider's own acts or omissions."),
    ("h2", "5. Exclusivity"),
    ("p", "During the term, Client shall not engage any other third-party provider for services "
          "substantially similar to those described herein without Provider's prior written consent, "
          "which shall not be unreasonably withheld."),
    ("h2", "6. Termination for Convenience"),
    ("p", "Client may terminate this Agreement for convenience upon ninety (90) days written notice, "
          "subject to payment of an early termination fee equal to 50% of the fees that would have been "
          "payable for the remainder of the then-current term."),
    ("h2", "7. Confidentiality"),
    ("p", "Confidentiality obligations survive termination indefinitely, with no defined end date, "
          "which is broader than the Client's standard 3-year post-termination confidentiality window."),
    ("p", ""),
    ("p", "[DRAFT - NOT YET SIGNED BY EITHER PARTY]"),
]

NORTHWIND_STEELFORGE = [
    ("h1", "PARTS SUPPLY AGREEMENT"),
    ("p", "Between SteelForge Parts Supply Co. (\"Vendor\") and Northwind Manufacturing (\"Client\"). "
          "Effective Date: 14 February 2026. Agreement Reference: NW-SFA-2026-0012."),
    ("h2", "1. Scope of Supply"),
    ("p", "Vendor shall supply precision-machined steel components per the standing purchase order "
          "schedule set out in Schedule A, for use in Client's Line 3 production process."),
    ("h2", "2. Payment Terms"),
    ("p", "Client shall pay Vendor USD 65,000 per month against a standing purchase order, due Net 30 "
          "from invoice date. Overdue balances accrue a late payment penalty of 1% per week, compounding, "
          "until paid in full."),
    ("h2", "3. Term and Termination"),
    ("p", "This Agreement shall commence on the Effective Date and continue for an initial term of "
          "twelve (12) months. UNLESS EITHER PARTY PROVIDES WRITTEN NOTICE OF NON-RENEWAL AT LEAST "
          "FORTY-FIVE (45) DAYS PRIOR TO THE END OF THE THEN-CURRENT TERM, THIS AGREEMENT SHALL "
          "AUTOMATICALLY RENEW FOR SUCCESSIVE TWELVE (12) MONTH TERMS at then-current rates plus a 3% "
          "uplift."),
    ("h2", "4. Exclusivity"),
    ("p", "Client shall not procure substantially similar parts from any alternate supplier during the "
          "Term without payment of a buy-out fee equal to 10% of the annual contract value."),
    ("h2", "5. Delivery"),
    ("p", "Vendor shall use commercially reasonable efforts to meet delivery schedules; delays shall not "
          "constitute a breach of this Agreement. If Client's quarterly order volume falls below 80% of "
          "the committed minimum, Client shall pay the shortfall at full unit price."),
    ("h2", "6. Early Termination Penalty"),
    ("p", "Should Client terminate this Agreement for convenience prior to the end of the then-current "
          "term, Client shall pay an early termination fee equal to 25% of the remaining contract value, "
          "due within thirty (30) days of the termination notice."),
    ("h2", "7. Governing Law"),
    ("p", "This Agreement shall be governed by the laws of the State of Ohio, without regard to its "
          "conflict of laws principles."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date."),
]

NORTHWIND_AUTOMATION = [
    ("h1", "STATEMENT OF WORK"),
    ("p", "Project: Plant Automation Rollout - Line 3 Robotics Integration. Between Northwind "
          "Manufacturing (\"Client\") and Vantage Automation Partners (\"Contractor\"). SOW Reference: "
          "NW-SOW-2026-0044."),
    ("h2", "1. Project Overview"),
    ("p", "Contractor shall assess, design, procure, and install a robotic automation cell on Client's "
          "Line 3, including integration with the existing PLC network and operator training."),
    ("h2", "2. Staffing Plan"),
    ("p", "Contractor shall provide the following roles for the duration of the engagement: two (2) "
          "Automation Engineers (PLC programming, robotics integration), one (1) Controls Engineer "
          "(industrial controls, safety systems), and one (1) Project Manager at partial allocation."),
    ("h2", "3. Timeline and Milestones"),
    ("p", "Kickoff: within 8 days of signing. Milestone 1 - Line Assessment & Design: day 22. Milestone 2 "
          "- Robotic Cell Procurement: day 45. Milestone 3 - Install & Integration: day 95. Milestone 4 - "
          "Go-Live & Handover: day 132."),
    ("h2", "4. Payment Terms"),
    ("p", "Client shall pay Contractor a fixed fee of USD 210,000 across four milestone-based invoices, "
          "payable Net 30. The final 20% of fees is withheld until Go-Live sign-off."),
    ("h2", "5. Equipment Procurement"),
    ("p", "Robotics hardware ordered on Client's behalf under this SOW is non-cancellable once placed, "
          "regardless of subsequent changes to project scope or schedule."),
    ("h2", "6. Termination"),
    ("p", "Either party may terminate this SOW for convenience with twenty-one (21) days written notice. "
          "Committed equipment orders remain payable notwithstanding termination."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Statement of Work as of the date first "
          "written above."),
]

BRIGHTWAVE_MEDSUPPLY = [
    ("h1", "MEDICAL SUPPLY DISTRIBUTION AGREEMENT"),
    ("p", "Between MedSupply Distribution Inc. (\"Vendor\") and BrightWave Health (\"Client\"). "
          "Effective Date: 3 November 2025. Agreement Reference: BWH-MDA-2026-0027."),
    ("h2", "1. Scope of Supply"),
    ("p", "Vendor shall supply medical consumables and formulary items to Client's facilities per the "
          "ordering schedule in Schedule A, subject to Vendor's standard lead times."),
    ("h2", "2. Payment Terms"),
    ("p", "Client shall pay Vendor USD 120,000 per quarter, invoiced in advance, due Net 60 from invoice "
          "date. Overdue balances accrue a late payment penalty of 1.25% per month, compounding, until "
          "paid in full. Pricing is subject to annual formulary review."),
    ("h2", "3. Term and Termination"),
    ("p", "This Agreement shall commence on the Effective Date and continue for an initial term of "
          "twenty-four (24) months. UNLESS CLIENT PROVIDES WRITTEN NOTICE OF NON-RENEWAL AT LEAST NINETY "
          "(90) DAYS PRIOR TO THE END OF THE THEN-CURRENT TERM, THIS AGREEMENT SHALL AUTOMATICALLY RENEW "
          "FOR AN ADDITIONAL TWENTY-FOUR (24) MONTHS at then-current rates plus a 5% uplift."),
    ("h2", "4. Delivery and Recalls"),
    ("p", "Vendor shall use commercially reasonable efforts to fulfill orders within the standard lead "
          "time; delays shall not constitute a breach of this Agreement. Client bears logistics cost of "
          "any product recall communicated by Vendor, regardless of cause."),
    ("h2", "5. Early Termination Penalty"),
    ("p", "Should Client terminate this Agreement for convenience prior to the end of the then-current "
          "term, Client shall pay an early termination fee equal to 35% of the remaining contract value, "
          "due within fifteen (15) days of the termination notice."),
    ("h2", "6. Governing Law"),
    ("p", "This Agreement shall be governed by the laws of the State of Illinois, without regard to its "
          "conflict of laws principles."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date."),
]

BRIGHTWAVE_PORTAL = [
    ("h1", "STATEMENT OF WORK"),
    ("p", "Project: Patient Portal Modernization. Between BrightWave Health (\"Client\") and Meridian "
          "Digital Health (\"Contractor\"). SOW Reference: BWH-SOW-2026-0019."),
    ("h2", "1. Project Overview"),
    ("p", "Contractor shall design, build, and deliver a modernized patient-facing self-service portal, "
          "including appointment scheduling, secure messaging, and billing integration."),
    ("h2", "2. Staffing Plan"),
    ("p", "Contractor shall provide one (1) Backend Developer, one (1) Frontend Developer at 80% "
          "allocation, one (1) QA Engineer at 50% allocation, and a Project Manager at partial "
          "allocation."),
    ("h2", "3. Timeline and Milestones"),
    ("p", "Kickoff: within 15 days of signing. Milestone 1 - Requirements & HIPAA Compliance Review: day "
          "30. Milestone 2 - Backend API Complete: day 68. Milestone 3 - Frontend Integration Complete: "
          "day 102. Milestone 4 - UAT Sign-off: day 128. Final Delivery: day 150."),
    ("h2", "4. Payment Terms"),
    ("p", "Client shall pay Contractor a fixed monthly retainer of USD 38,000, invoiced monthly in "
          "arrears, payable Net 30. Milestone-based bonus payments of USD 6,000 apply upon on-time "
          "completion of Milestones 2 and 3."),
    ("h2", "5. Data Protection"),
    ("p", "Any Contractor-caused exposure of Protected Health Information (PHI) triggers full liability "
          "on the part of Contractor, with no cap on damages."),
    ("h2", "6. Termination"),
    ("p", "Either party may terminate this SOW for cause with thirty (30) days written notice. Client "
          "shall be liable for all fees accrued through the termination effective date plus a wind-down "
          "fee equal to three (3) weeks of retainer."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Statement of Work as of the date first "
          "written above."),
]

BRIGHTWAVE_DPA = [
    ("h1", "DATA PROCESSING AGREEMENT (DRAFT - v2, PENDING SIGNATURE)"),
    ("p", "Between BrightWave Health (\"Client\") and Third-Party Analytics Solutions LLC (\"Processor\"). "
          "Draft Reference: BWH-DPA-2026-DRAFT-v2. STATUS: Not yet executed - under legal review. This "
          "DPA governs data handling under the parties' Master Services Agreement."),
    ("h2", "1. Scope of Processing"),
    ("p", "Processor shall process Personal Data solely to provide analytics services described in the "
          "parent Master Services Agreement, and solely on Client's documented instructions."),
    ("h2", "2. Security Measures"),
    ("p", "Processor shall implement reasonable security measures appropriate to the nature of the "
          "Personal Data processed."),
    ("h2", "3. Breach Notification"),
    ("p", "Processor shall notify Client of any Personal Data Breach within ten (10) business days of "
          "becoming aware of such breach."),
    ("h2", "4. Sub-processors and International Transfers"),
    ("p", "Processor may engage sub-processors and transfer Personal Data internationally without prior "
          "written approval from Client."),
    ("h2", "5. Term and Termination"),
    ("p", "This DPA terminates automatically upon termination of the parent Master Services Agreement. "
          "Processor shall delete or return Personal Data within a sixty (60) day transition period "
          "following termination."),
    ("h2", "6. Audit Rights"),
    ("p", "This Agreement does not include a clause granting Client the right to audit Processor's data "
          "handling practices."),
    ("p", ""),
    ("p", "[DRAFT - NOT YET SIGNED BY EITHER PARTY]"),
]


ACME_NIMBUS_MIGRATION = [
    ("h1", "STATEMENT OF WORK"),
    ("p", "Project: NimbusCloud Migration Engagement. Between Acme Retail Holdings (\"Client\") and "
          "NimbusCloud Technologies Pvt Ltd (\"Contractor\"). SOW Reference: NCT-SOW-2026-0058."),
    ("h2", "1. Project Overview"),
    ("p", "Contractor shall assess, plan, and execute migration of Client's remaining on-premises "
          "workloads onto the NimbusCloud platform, in two production migration waves."),
    ("h2", "2. Staffing Plan"),
    ("p", "Contractor shall provide one (1) Backend Developer at 60% allocation, one (1) QA Engineer at "
          "40% allocation, and a Project Manager at partial allocation for the duration of the "
          "engagement."),
    ("h2", "3. Timeline and Milestones"),
    ("p", "Kickoff: within 12 days of signing. Milestone 1 - Workload Assessment: day 26. Milestone 2 - "
          "Non-Prod Migration: day 58. Milestone 3 - Prod Migration Wave 1: day 98. Milestone 4 - Prod "
          "Migration Wave 2 & Handover: day 140."),
    ("h2", "4. Payment Terms"),
    ("p", "Client shall pay Contractor a fixed fee of USD 96,000 across four milestone-based invoices, "
          "payable Net 30."),
    ("h2", "5. Rollback Responsibility"),
    ("p", "If a migrated workload must be rolled back to its prior environment due to Contractor error, "
          "Contractor shall bear the cost of the rollback."),
    ("h2", "6. Termination"),
    ("p", "Either party may terminate this SOW for convenience with twenty-one (21) days written notice. "
          "Work completed through the termination date remains payable."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Statement of Work as of the date first "
          "written above."),
]

ACME_NIMBUS_ADDENDUM = [
    ("h1", "DATA RESIDENCY ADDENDUM (DRAFT - v1, PENDING SIGNATURE)"),
    ("p", "Addendum to the Vendor Services Agreement (Reference NCT-VSA-2026-0142) between Acme Retail "
          "Holdings (\"Client\") and NimbusCloud Technologies Pvt Ltd (\"Vendor\"). Draft Reference: "
          "NCT-ADD-2026-DRAFT-v1. STATUS: Not yet executed - under legal review."),
    ("h2", "1. Purpose"),
    ("p", "This Addendum modifies the parent Vendor Services Agreement solely with respect to data "
          "residency and storage-location terms."),
    ("h2", "2. Data Storage Location"),
    ("p", "Vendor shall store Client data primarily within the approved region, with disaster-recovery "
          "replication as Vendor deems appropriate."),
    ("h2", "3. Remediation"),
    ("p", "If Vendor stores Client data outside the approved region, Client may require remediation at "
          "Vendor's cost within thirty (30) days of written notice."),
    ("h2", "4. Term"),
    ("p", "This Addendum terminates automatically upon termination of the parent Vendor Services "
          "Agreement and otherwise follows the notice provisions of that Agreement."),
    ("p", ""),
    ("p", "[DRAFT - NOT YET SIGNED BY EITHER PARTY]"),
]

ACME_NIMBUS_NDA = [
    ("h1", "MUTUAL NON-DISCLOSURE AGREEMENT"),
    ("p", "Between Acme Retail Holdings and NimbusCloud Technologies Pvt Ltd (together, the "
          "\"Parties\"). Effective Date: 3 December 2025. Agreement Reference: NCT-NDA-2025-0091."),
    ("h2", "1. Confidential Information"),
    ("p", "\"Confidential Information\" means any and all information disclosed by either party, in any "
          "form, whether or not marked as confidential."),
    ("h2", "2. Exclusions"),
    ("p", "Confidential Information does not include information that: (a) is or becomes public through "
          "no fault of the receiving party; (b) was independently developed without reference to the "
          "disclosed information; or (c) is required to be disclosed by law or court order, provided "
          "notice is given to the disclosing party."),
    ("h2", "3. Term"),
    ("p", "This Agreement's confidentiality obligations remain in effect for three (3) years from the "
          "date of disclosure. Obligations with respect to trade secrets shall survive termination of "
          "this Agreement indefinitely."),
    ("h2", "4. Remedies"),
    ("p", "The disclosing party may seek injunctive relief without posting bond, in addition to other "
          "remedies available at law or equity. Breach of confidentiality shall trigger liquidated "
          "damages of USD 25,000 per incident."),
    ("h2", "5. Governing Law"),
    ("p", "This Agreement shall be governed by the laws of the State of Delaware, without regard to its "
          "conflict of laws principles."),
    ("p", ""),
    ("p", "IN WITNESS WHEREOF, the parties have executed this Agreement as of the Effective Date."),
]


if __name__ == "__main__":
    base = os.path.join(os.path.dirname(__file__), "..", "assets", "contracts")
    make_pdf(PROJECT1_V1, os.path.join(base, "acme_nimbus_vendor_agreement_v1.pdf"),
              "Vendor Services Agreement (Original) - NimbusCloud")
    make_pdf(PROJECT1_V2, os.path.join(base, "acme_nimbus_vendor_agreement.pdf"),
              "Vendor Services Agreement Amendment 1 - NimbusCloud")
    make_pdf(PROJECT2, os.path.join(base, "acme_phoenix_statement_of_work.pdf"),
              "Statement of Work - Project Phoenix")
    make_pdf(PROJECT3, os.path.join(base, "acme_quantum_draft_msa.pdf"),
              "Draft MSA - Quantum Retail Solutions")
    make_pdf(NORTHWIND_STEELFORGE, os.path.join(base, "northwind_steelforge_supply_agreement.pdf"),
              "Parts Supply Agreement - SteelForge")
    make_pdf(NORTHWIND_AUTOMATION, os.path.join(base, "northwind_automation_sow.pdf"),
              "Statement of Work - Line 3 Automation")
    make_pdf(BRIGHTWAVE_MEDSUPPLY, os.path.join(base, "brightwave_medsupply_distribution_agreement.pdf"),
              "Medical Supply Distribution Agreement - MedSupply")
    make_pdf(BRIGHTWAVE_PORTAL, os.path.join(base, "brightwave_portal_sow.pdf"),
              "Statement of Work - Patient Portal")
    make_pdf(BRIGHTWAVE_DPA, os.path.join(base, "brightwave_dpa_draft.pdf"),
              "Draft DPA - Third-Party Analytics")
    make_pdf(ACME_NIMBUS_MIGRATION, os.path.join(base, "acme_nimbus_migration_sow.pdf"),
              "Statement of Work - NimbusCloud Migration")
    make_pdf(ACME_NIMBUS_ADDENDUM, os.path.join(base, "acme_nimbus_addendum.pdf"),
              "Draft Data Residency Addendum - NimbusCloud")
    make_pdf(ACME_NIMBUS_NDA, os.path.join(base, "acme_nimbus_nda.pdf"),
              "Mutual NDA - NimbusCloud")
