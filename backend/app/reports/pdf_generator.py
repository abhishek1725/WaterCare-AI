"""Professional PDF Screening Report & QR Code generator using ReportLab and qrcode."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import qrcode
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.services.rule_engine import MANDATORY_LIMITATION_TEXT

PRIMARY_BLUE = colors.HexColor("#0284C7")
DARK_SLATE = colors.HexColor("#0F172A")
MUTED_SLATE = colors.HexColor("#475569")
LIGHT_CYAN = colors.HexColor("#F0F9FF")
BORDER_GRAY = colors.HexColor("#CBD5E1")


def _status_color(status_text: str) -> colors.Color:
    if status_text == "Within acceptable limits":
        return colors.HexColor("#059669")
    if status_text == "Requires attention":
        return colors.HexColor("#D97706")
    return colors.HexColor("#DC2626")


def build_qr_png_bytes(payload_url: str) -> bytes:
    """Generate a crisp PNG QR code encoding the public report verification URL."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(payload_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def generate_screening_pdf(
    output_path: Path,
    *,
    report_number: str,
    qr_payload_url: str,
    snapshot: dict[str, Any],
) -> Path:
    """Render AI-ASSISTED WATER QUALITY SCREENING REPORT PDF to disk."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "WCTitle",
        parent=styles["Heading1"],
        fontSize=15,
        leading=19,
        textColor=colors.white,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "WCSubtitle",
        parent=styles["Normal"],
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#E0F2FE"),
    )
    section_style = ParagraphStyle(
        "WCSection",
        parent=styles["Heading2"],
        fontSize=11,
        leading=14,
        textColor=PRIMARY_BLUE,
        spaceBefore=8,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "WCBody",
        parent=styles["Normal"],
        fontSize=8.8,
        leading=12.5,
        textColor=DARK_SLATE,
    )
    muted_style = ParagraphStyle(
        "WCMuted",
        parent=styles["Normal"],
        fontSize=8,
        leading=11,
        textColor=MUTED_SLATE,
    )
    disclaimer_style = ParagraphStyle(
        "WCDisclaimer",
        parent=styles["Normal"],
        fontSize=8.2,
        leading=11.5,
        textColor=colors.HexColor("#7C2D12"),
    )

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=14 * mm,
        bottomMargin=18 * mm,
        title=f"WaterCare AI Screening Report - {report_number}",
        author="WaterCare AI",
    )

    def _draw_footer(canvas, doc_obj):
        canvas.saveState()
        canvas.setStrokeColor(BORDER_GRAY)
        canvas.setLineWidth(0.5)
        canvas.line(16 * mm, 13 * mm, A4[0] - 16 * mm, 13 * mm)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(MUTED_SLATE)
        canvas.drawString(
            16 * mm,
            9 * mm,
            f"WaterCare AI | Screening Report {report_number} | Not an official laboratory safety certificate",
        )
        canvas.drawRightString(A4[0] - 16 * mm, 9 * mm, f"Page {doc_obj.page}")
        canvas.restoreState()

    story: list[Any] = []

    # Header Banner
    header_table = Table(
        [
            [
                Paragraph("WaterCare AI", subtitle_style),
                Paragraph(f"Report ID: {report_number}", subtitle_style),
            ],
            [
                Paragraph("AI-ASSISTED WATER QUALITY SCREENING REPORT", title_style),
                Paragraph(
                    f"Generated: {snapshot.get('generated_at_display', datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC'))}",
                    subtitle_style,
                ),
            ],
        ],
        colWidths=[122 * mm, 56 * mm],
    )
    header_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PRIMARY_BLUE),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 10),
            ]
        )
    )
    story.append(header_table)
    story.append(Spacer(1, 6 * mm))

    # Property & Test Metadata Table
    story.append(Paragraph("Property & Sample Information", section_style))
    meta_rows = [
        [
            Paragraph("<b>Organization</b>", body_style),
            Paragraph(str(snapshot.get("organization_name", "-")), body_style),
            Paragraph("<b>Site / Location</b>", body_style),
            Paragraph(str(snapshot.get("location_name", snapshot.get("house_name", "-"))), body_style),
        ],
        [
            Paragraph("<b>Property ID</b>", body_style),
            Paragraph(str(snapshot.get("property_id", "-")), body_style),
            Paragraph("<b>Facility / House</b>", body_style),
            Paragraph(str(snapshot.get("house_name", "-")), body_style),
        ],
        [
            Paragraph("<b>Owner Name</b>", body_style),
            Paragraph(str(snapshot.get("owner_name", "-")), body_style),
            Paragraph("<b>Water Source</b>", body_style),
            Paragraph(str(snapshot.get("water_source", "-")), body_style),
        ],
        [
            Paragraph("<b>Address</b>", body_style),
            Paragraph(str(snapshot.get("address", "-")), body_style),
            Paragraph("<b>Test Date & Time</b>", body_style),
            Paragraph(str(snapshot.get("tested_at_display", "-")), body_style),
        ],
        [
            Paragraph("<b>Sample Quantity</b>", body_style),
            Paragraph(f"{snapshot.get('sample_quantity_liters', '-')} L", body_style),
            Paragraph("<b>Treatment Quantity</b>", body_style),
            Paragraph(f"{snapshot.get('treatment_quantity_liters', '-')} L", body_style),
        ],
        [
            Paragraph("<b>Testing Method</b>", body_style),
            Paragraph(
                f"{snapshot.get('testing_method', 'MANUAL')} ({snapshot.get('data_source_type', 'MANUAL')})",
                body_style,
            ),
            Paragraph("<b>Test Code</b>", body_style),
            Paragraph(str(snapshot.get("test_code", "-")), body_style),
        ],
    ]
    meta_table = Table(meta_rows, colWidths=[34 * mm, 55 * mm, 36 * mm, 53 * mm])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_CYAN),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_CYAN),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 5 * mm))

    # Screening Result Summary & ML Status
    overall_status = snapshot.get("overall_screening_result", "Requires attention")
    ml_status = snapshot.get("ml_status", "NOT_AVAILABLE")
    ml_val_status = snapshot.get("ml_validation_status", "DEVELOPMENT_UNVALIDATED")
    ml_text = (
        f"{ml_val_status} (Not independently validated; trained on synthetic data) — "
        f"Predicted Class: {snapshot.get('ml_predicted_label')} "
        f"| Model Class Score: {snapshot.get('ml_probability_score')} (not a safety probability)"
        if ml_status == "AVAILABLE" and snapshot.get("ml_predicted_label")
        else "NOT_AVAILABLE — ML model integration pending (screening based on BIS IS 10500:2012 rules)"
    )

    summary_table = Table(
        [
            [
                Paragraph("<b>Overall Screening Category</b>", body_style),
                Paragraph(f"<b>{overall_status}</b>", body_style),
            ],
            [
                Paragraph("<b>ML Integration Status</b>", body_style),
                Paragraph(ml_text, body_style),
            ],
        ],
        colWidths=[52 * mm, 126 * mm],
    )
    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("TEXTCOLOR", (1, 0), (1, 0), _status_color(overall_status)),
                ("GRID", (0, 0), (-1, -1), 0.6, BORDER_GRAY),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(summary_table)
    story.append(Spacer(1, 5 * mm))

    # Parameter Assessment Table
    story.append(Paragraph("BIS IS 10500:2012 Parameter Screening", section_style))
    param_rows = [
        [
            Paragraph("<b>Parameter</b>", body_style),
            Paragraph("<b>Measured</b>", body_style),
            Paragraph("<b>Acceptable</b>", body_style),
            Paragraph("<b>Permissible</b>", body_style),
            Paragraph("<b>Status</b>", body_style),
        ]
    ]
    explanations: list[str] = []
    for p in snapshot.get("parameters", []):
        param_rows.append(
            [
                Paragraph(str(p.get("parameter", "")), body_style),
                Paragraph(f"{p.get('measured_value')} {p.get('unit', '')}", body_style),
                Paragraph(str(p.get("acceptable_limit", "")), body_style),
                Paragraph(str(p.get("permissible_limit", "")), body_style),
                Paragraph(f"<b>{p.get('status', '')}</b>", body_style),
            ]
        )
        explanations.append(f"• <b>{p.get('parameter')}:</b> {p.get('explanation')}")

    param_table = Table(param_rows, colWidths=[28 * mm, 32 * mm, 30 * mm, 32 * mm, 56 * mm])
    param_style_cmds = [
        ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_BLUE),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    for idx, p in enumerate(snapshot.get("parameters", []), start=1):
        param_style_cmds.append(("TEXTCOLOR", (4, idx), (4, idx), _status_color(p.get("status", ""))))
    param_table.setStyle(TableStyle(param_style_cmds))
    story.append(param_table)
    story.append(Spacer(1, 3 * mm))

    for exp in explanations:
        story.append(Paragraph(exp, muted_style))
    story.append(Spacer(1, 4 * mm))

    # A. Recommended Treatment
    story.append(Paragraph("A. Recommended Treatment", section_style))
    rec_summary = snapshot.get("recommendation_summary", "")
    if rec_summary:
        story.append(Paragraph(rec_summary, body_style))
        story.append(Spacer(1, 2 * mm))
    for item in snapshot.get("recommendation_items", []):
        param_label = item.get("parameter", item.get("category", "General"))
        approach = item.get("recommended_approach", item.get("title", ""))
        objective = item.get("treatment_objective", item.get("guidance", ""))
        precautions = item.get("precautions", item.get("treatment_context", ""))
        story.append(
            Paragraph(
                f"• <b>Parameter:</b> {param_label} | <b>Approach:</b> {approach}<br/>"
                f"&nbsp;&nbsp;<b>Objective:</b> {objective}<br/>"
                f"&nbsp;&nbsp;<b>Precautions:</b> {precautions}",
                muted_style,
            )
        )
    story.append(Spacer(1, 3 * mm))

    # B. Actual Treatment Details
    story.append(Paragraph("B. Actual Treatment Details", section_style))
    actual_treatments = snapshot.get("actual_treatments") or []
    if not actual_treatments:
        story.append(Paragraph("No treatment record available.", body_style))
    else:
        for trt in actual_treatments:
            trt_rows = [
                [
                    Paragraph("<b>Treatment Code</b>", body_style),
                    Paragraph(str(trt.get("treatment_code", "-")), body_style),
                    Paragraph("<b>Status</b>", body_style),
                    Paragraph(f"<b>{trt.get('status', '-')}</b>", body_style),
                ],
                [
                    Paragraph("<b>Treatment Method</b>", body_style),
                    Paragraph(str(trt.get("treatment_method", "-")), body_style),
                    Paragraph("<b>Target Parameter</b>", body_style),
                    Paragraph(str(trt.get("target_parameter", "General")), body_style),
                ],
                [
                    Paragraph("<b>Quantity Treated</b>", body_style),
                    Paragraph(f"{trt.get('treatment_quantity_liters', '-')} L", body_style),
                    Paragraph("<b>Treatment Date</b>", body_style),
                    Paragraph(str(trt.get("treatment_date_display", "-")), body_style),
                ],
                [
                    Paragraph("<b>Performed By</b>", body_style),
                    Paragraph(str(trt.get("performed_by") or "Not specified"), body_style),
                    Paragraph("<b>Materials / Equipment</b>", body_style),
                    Paragraph(str(trt.get("materials_used") or "Not specified"), body_style),
                ],
                [
                    Paragraph("<b>Treatment Notes</b>", body_style),
                    Paragraph(str(trt.get("notes") or trt.get("treatment_description") or "None"), body_style),
                    Paragraph("", body_style),
                    Paragraph("", body_style),
                ],
            ]
            trt_tbl = Table(trt_rows, colWidths=[34 * mm, 55 * mm, 36 * mm, 53 * mm])
            trt_tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (0, -1), LIGHT_CYAN),
                        ("BACKGROUND", (2, 0), (2, 3), LIGHT_CYAN),
                        ("SPAN", (1, 4), (3, 4)),
                        ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 5),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                        ("TOPPADDING", (0, 0), (-1, -1), 3),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ]
                )
            )
            story.append(trt_tbl)
            story.append(Spacer(1, 2 * mm))
    story.append(Spacer(1, 2 * mm))

    # C. Post-Treatment Assessment
    story.append(Paragraph("C. Post-Treatment Assessment", section_style))
    post_comp = snapshot.get("post_treatment_assessment")
    if not post_comp:
        story.append(Paragraph("Post-treatment water-quality verification is pending.", body_style))
    else:
        assess = post_comp.get("comparative_assessment", {})
        story.append(
            Paragraph(
                f"<b>Overall Outcome:</b> {assess.get('overall_outcome', '-')} | "
                f"<b>Updated BIS Status:</b> {assess.get('final_post_treatment_status', '-')}",
                body_style,
            )
        )
        story.append(Spacer(1, 2 * mm))
        cmp_rows = [
            [
                Paragraph("<b>Parameter</b>", body_style),
                Paragraph("<b>Before</b>", body_style),
                Paragraph("<b>After</b>", body_style),
                Paragraph("<b>Change</b>", body_style),
                Paragraph("<b>Result</b>", body_style),
            ]
        ]
        for pc in assess.get("parameter_comparisons", []):
            pct = f"{pc.get('percentage_change'):+.1f}%" if pc.get("percentage_change") is not None else "N/A"
            cmp_rows.append(
                [
                    Paragraph(str(pc.get("parameter", "")), body_style),
                    Paragraph(f"{pc.get('original_value')} ({pc.get('original_status')})", muted_style),
                    Paragraph(f"{pc.get('post_treatment_value')} ({pc.get('post_treatment_status')})", muted_style),
                    Paragraph(f"{pc.get('absolute_difference'):+} ({pct})", body_style),
                    Paragraph(f"<b>{pc.get('change_direction', '')}</b>", body_style),
                ]
            )
        post_tbl = Table(cmp_rows, colWidths=[26 * mm, 44 * mm, 44 * mm, 32 * mm, 32 * mm])
        post_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_BLUE),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(post_tbl)
    story.append(Spacer(1, 4 * mm))

    # QR Code Verification Block & Mandatory Disclaimer
    qr_bytes = build_qr_png_bytes(qr_payload_url)
    qr_img = Image(io.BytesIO(qr_bytes), width=28 * mm, height=28 * mm)

    limitation_text = snapshot.get("limitation_notice") or MANDATORY_LIMITATION_TEXT
    verify_block = Table(
        [
            [
                qr_img,
                [
                    Paragraph("<b>Public QR Report Verification</b>", body_style),
                    Paragraph(
                        f"Scan this QR code or visit:<br/><font color='#0284C7'>{qr_payload_url}</font>",
                        muted_style,
                    ),
                    Spacer(1, 2 * mm),
                    Paragraph(f"<b>Testing Limitation & Disclaimer:</b> {limitation_text}", disclaimer_style),
                ],
            ]
        ],
        colWidths=[32 * mm, 146 * mm],
    )
    verify_block.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFFBEB")),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#F59E0B")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 7),
                ("RIGHTPADDING", (0, 0), (-1, -1), 7),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(verify_block)

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    return output_path


def generate_combined_comparison_pdf(
    output_path: Path,
    *,
    report_number: str,
    qr_payload_url: str,
    snapshot: dict[str, Any],
) -> Path:
    """Render combined Before-and-After Water Treatment Comparison PDF report."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "WCCmpTitle",
        parent=styles["Heading1"],
        fontSize=14,
        leading=18,
        textColor=colors.white,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "WCCmpSubtitle",
        parent=styles["Normal"],
        fontSize=8.8,
        leading=11.5,
        textColor=colors.HexColor("#E0F2FE"),
    )
    section_style = ParagraphStyle(
        "WCCmpSection",
        parent=styles["Heading2"],
        fontSize=10.5,
        leading=13.5,
        textColor=PRIMARY_BLUE,
        spaceBefore=7,
        spaceAfter=3,
    )
    body_style = ParagraphStyle(
        "WCCmpBody",
        parent=styles["Normal"],
        fontSize=8.4,
        leading=11.8,
        textColor=DARK_SLATE,
    )
    muted_style = ParagraphStyle(
        "WCCmpMuted",
        parent=styles["Normal"],
        fontSize=7.8,
        leading=10.8,
        textColor=MUTED_SLATE,
    )
    disclaimer_style = ParagraphStyle(
        "WCCmpDisclaimer",
        parent=styles["Normal"],
        fontSize=8.0,
        leading=11.2,
        textColor=colors.HexColor("#7C2D12"),
    )

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=15 * mm,
        rightMargin=15 * mm,
        topMargin=13 * mm,
        bottomMargin=17 * mm,
        title=f"WaterCare AI Before-and-After Comparison Report - {report_number}",
        author="WaterCare AI",
    )

    def _draw_footer(canvas, doc_obj):
        canvas.saveState()
        canvas.setStrokeColor(BORDER_GRAY)
        canvas.setLineWidth(0.5)
        canvas.line(15 * mm, 12 * mm, A4[0] - 15 * mm, 12 * mm)
        canvas.setFont("Helvetica", 7.3)
        canvas.setFillColor(MUTED_SLATE)
        canvas.drawString(
            15 * mm,
            8.5 * mm,
            f"WaterCare AI | Before-and-After Comparison {report_number} | Not an official drinking-water safety certificate",
        )
        canvas.drawRightString(A4[0] - 15 * mm, 8.5 * mm, f"Page {doc_obj.page}")
        canvas.restoreState()

    comp = snapshot.get("comparison", {})
    orig = comp.get("original_test", {})
    trt = comp.get("treatment_details", {})
    post = comp.get("post_treatment_test", {})
    assess = comp.get("comparative_assessment", {})

    story: list[Any] = []

    # Header
    header_table = Table(
        [
            [
                Paragraph("WaterCare AI", subtitle_style),
                Paragraph(f"Report ID: {report_number}", subtitle_style),
            ],
            [
                Paragraph("BEFORE-AND-AFTER WATER TREATMENT COMPARISON REPORT", title_style),
                Paragraph(
                    f"Generated: {snapshot.get('generated_at_display', '')}",
                    subtitle_style,
                ),
            ],
        ],
        colWidths=[124 * mm, 56 * mm],
    )
    header_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PRIMARY_BLUE),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, 0), 7),
                ("BOTTOMPADDING", (0, 1), (-1, 1), 9),
            ]
        )
    )
    story.append(header_table)
    story.append(Spacer(1, 4 * mm))

    # Property summary
    meta_table = Table(
        [
            [
                Paragraph("<b>Organization</b>", body_style),
                Paragraph(str(snapshot.get("organization_name", "-")), body_style),
                Paragraph("<b>Site / Location</b>", body_style),
                Paragraph(str(snapshot.get("location_name", snapshot.get("house_name", "-"))), body_style),
            ],
            [
                Paragraph("<b>Property ID</b>", body_style),
                Paragraph(str(snapshot.get("property_id", "-")), body_style),
                Paragraph("<b>Facility / House</b>", body_style),
                Paragraph(str(snapshot.get("house_name", "-")), body_style),
            ],
            [
                Paragraph("<b>Water Source</b>", body_style),
                Paragraph(str(snapshot.get("water_source", "-")), body_style),
                Paragraph("<b>Comparison Code</b>", body_style),
                Paragraph(str(snapshot.get("comparison_code", "-")), body_style),
            ],
            [
                Paragraph("<b>Address</b>", body_style),
                Paragraph(str(snapshot.get("address", "-")), body_style),
                Paragraph("<b>Overall Outcome</b>", body_style),
                Paragraph(f"<b>{assess.get('overall_outcome', '-')}</b>", body_style),
            ],
        ],
        colWidths=[32 * mm, 58 * mm, 34 * mm, 56 * mm],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_CYAN),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_CYAN),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(meta_table)

    # A. Original & C. Post-Treatment Summary + B. Treatment Details
    story.append(Paragraph("A. Original Test & C. Post-Treatment Summary", section_style))
    orig_ml = (orig.get("ml_prediction") or {})
    post_ml = (post.get("ml_prediction") or {})
    stage_table = Table(
        [
            [
                Paragraph("<b>Stage</b>", body_style),
                Paragraph("<b>Test Code & Source</b>", body_style),
                Paragraph("<b>BIS Screening</b>", body_style),
                Paragraph("<b>ML Classification (DEVELOPMENT_UNVALIDATED)</b>", body_style),
            ],
            [
                Paragraph("Original", body_style),
                Paragraph(f"{orig.get('test_code', '-')} ({orig.get('data_source_type', 'MANUAL')})", body_style),
                Paragraph(str(orig.get("overall_screening_result", "-")), body_style),
                Paragraph(
                    f"{orig_ml.get('predicted_label', 'N/A')} (Score: {orig_ml.get('probability_score', 'N/A')})",
                    body_style,
                ),
            ],
            [
                Paragraph("Post-Treatment", body_style),
                Paragraph(f"{post.get('test_code', '-')} ({post.get('data_source_type', 'MANUAL')})", body_style),
                Paragraph(str(post.get("overall_screening_result", "-")), body_style),
                Paragraph(
                    f"{post_ml.get('predicted_label', 'N/A')} (Score: {post_ml.get('probability_score', 'N/A')})",
                    body_style,
                ),
            ],
        ],
        colWidths=[28 * mm, 48 * mm, 46 * mm, 58 * mm],
    )
    stage_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_BLUE),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(stage_table)

    story.append(Paragraph("B. Treatment Performed", section_style))
    story.append(
        Paragraph(
            f"<b>Code:</b> {trt.get('treatment_code', '-')} | <b>Method:</b> {trt.get('treatment_method', '-')} | "
            f"<b>Quantity:</b> {trt.get('treatment_quantity_liters', '-')} L | <b>Status:</b> {trt.get('status', '-')}<br/>"
            f"<b>Notes:</b> {trt.get('notes') or 'None recorded'}",
            body_style,
        )
    )

    # D. Before-and-After Comparison Table
    story.append(Paragraph("D. Before-and-After Parameter Comparison (BIS IS 10500:2012)", section_style))
    cmp_rows = [
        [
            Paragraph("<b>Parameter</b>", body_style),
            Paragraph("<b>Before</b>", body_style),
            Paragraph("<b>After</b>", body_style),
            Paragraph("<b>Diff / %</b>", body_style),
            Paragraph("<b>Limits (Acc / Perm)</b>", body_style),
            Paragraph("<b>Assessment</b>", body_style),
        ]
    ]
    explanations: list[str] = []
    for item in assess.get("parameter_comparisons", []):
        pct_str = f"{item.get('percentage_change'):+.1f}%" if item.get("percentage_change") is not None else "N/A"
        cmp_rows.append(
            [
                Paragraph(str(item.get("parameter", "")), body_style),
                Paragraph(f"{item.get('original_value')} ({item.get('original_status')})", muted_style),
                Paragraph(f"{item.get('post_treatment_value')} ({item.get('post_treatment_status')})", muted_style),
                Paragraph(f"{item.get('absolute_difference'):+} ({pct_str})", body_style),
                Paragraph(f"{item.get('acceptable_limit')} / {item.get('permissible_limit')}", muted_style),
                Paragraph(f"<b>{item.get('change_direction')}</b>", body_style),
            ]
        )
        explanations.append(f"• <b>{item.get('parameter')}:</b> {item.get('explanation')}")

    cmp_table = Table(cmp_rows, colWidths=[22 * mm, 34 * mm, 34 * mm, 26 * mm, 34 * mm, 30 * mm])
    cmp_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PRIMARY_BLUE),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(cmp_table)
    story.append(Spacer(1, 2.5 * mm))
    for exp in explanations:
        story.append(Paragraph(exp, muted_style))

    # E. Final Conclusion & Recommendations
    story.append(Paragraph("E. Final Conclusion & Post-Treatment Guidance", section_style))
    story.append(Paragraph(str(comp.get("final_conclusion", "")), body_style))
    add_rec = assess.get("additional_recommendations") or {}
    if add_rec.get("summary"):
        story.append(Spacer(1, 1.5 * mm))
        story.append(Paragraph(f"<b>Post-Treatment Guidance:</b> {add_rec.get('summary')}", muted_style))
    story.append(Spacer(1, 4 * mm))

    # QR Verification & Mandatory Disclaimer
    qr_bytes = build_qr_png_bytes(qr_payload_url)
    qr_img = Image(io.BytesIO(qr_bytes), width=26 * mm, height=26 * mm)
    limitation_text = snapshot.get("limitation_notice") or MANDATORY_LIMITATION_TEXT
    verify_block = Table(
        [
            [
                qr_img,
                [
                    Paragraph("<b>Public QR Verification</b>", body_style),
                    Paragraph(f"<font color='#0284C7'>{qr_payload_url}</font>", muted_style),
                    Spacer(1, 1.5 * mm),
                    Paragraph(f"<b>Disclaimer:</b> {limitation_text}", disclaimer_style),
                ],
            ]
        ],
        colWidths=[30 * mm, 150 * mm],
    )
    verify_block.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFFBEB")),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#F59E0B")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(verify_block)

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    return output_path


_ML_STATUS_MAP = {
    "Within acceptable limits": "സുരക്ഷിത പരിധിക്കുള്ളിൽ",
    "Requires attention": "ശ്രദ്ധ ആവശ്യമാണ്",
    "Outside reference limits": "അനുവദനീയ പരിധിക്ക് പുറത്താണ്",
}

_ML_PARAM_MAP = {
    "pH": "pH നില",
    "Turbidity": "കലക്കം (Turbidity)",
    "TDS": "ലയിച്ച ആകെ ഘനപദാർത്ഥങ്ങൾ (TDS)",
    "Multiple Parameters": "ഒന്നിലധികം ഘടകങ്ങൾ",
    "General": "പൊതുവായത്",
}

_ML_OUTCOME_MAP = {
    "Improved": "മെച്ചപ്പെട്ടു",
    "Partially Improved": "ഭാഗികമായി മെച്ചപ്പെട്ടു",
    "Deteriorated": "മോശമായി",
    "No Significant Change": "പ്രകടമായ മാറ്റമില്ല",
    "No significant change": "പ്രകടമായ മാറ്റമില്ല",
}

_ML_SOURCE_MAP = {
    "Well": "കിണർ",
    "Borewell": "കുഴൽക്കിണർ",
    "Municipal supply": "മുനിസിപ്പൽ ജലവിതരണം",
    "Water tank": "വാട്ടർ ടാങ്ക്",
    "Other": "മറ്റുള്ളവ",
}


def _find_chromium_binary() -> str | None:
    import shutil

    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        shutil.which("msedge"),
        shutil.which("chrome"),
        shutil.which("chromium"),
        shutil.which("google-chrome"),
    ]
    for path in candidates:
        if path and Path(path).exists():
            return str(path)
    return None


def _build_malayalam_html(
    *,
    report_number: str,
    qr_payload_url: str,
    snapshot: dict[str, Any],
    report_type: str,
) -> str:
    import base64
    import html

    esc = html.escape
    qr_b64 = base64.b64encode(build_qr_png_bytes(qr_payload_url)).decode("ascii")

    is_comparison = report_type == "COMBINED_COMPARISON"
    title_ml = (
        "ശുദ്ധീകരണത്തിന് മുമ്പും ശേഷവുമുള്ള ജലഗുണനിലവാര താരതമ്യ റിപ്പോർട്ട്"
        if is_comparison
        else "AI-അധിഷ്ഠിത ജലഗുണനിലവാര പരിശോധനാ റിപ്പോർട്ട്"
    )
    overall_raw = str(snapshot.get("overall_screening_result", ""))
    overall_ml = _ML_STATUS_MAP.get(overall_raw, overall_raw)
    source_raw = str(snapshot.get("water_source", "-"))
    source_ml = _ML_SOURCE_MAP.get(source_raw, source_raw)

    ml_status = snapshot.get("ml_status", "NOT_AVAILABLE")
    ml_val_status = snapshot.get("ml_validation_status", "PENDING_ARTIFACT")
    if ml_status == "AVAILABLE":
        ml_label = snapshot.get("ml_predicted_label") or "-"
        ml_prob = snapshot.get("ml_probability_score")
        ml_prob_txt = f"{ml_prob * 100:.1f}%" if ml_prob is not None else "-"
        ml_text = (
            f"വർഗ്ഗീകരണം: <b>{esc(str(ml_label))}</b> | ക്ലാസ് സ്കോർ: {esc(ml_prob_txt)} "
            f"(ഇത് സുരക്ഷാ സാധ്യതയല്ല; {esc(str(ml_val_status))} — കൃത്രിമ ഡാറ്റയിൽ പരിശീലിപ്പിച്ചത്, BIS നിയമങ്ങളെ മറികടക്കില്ല)"
        )
    else:
        ml_text = "ML മോഡൽ സംയോജനം കാത്തിരിക്കുന്നു (കൃത്രിമ ഫലങ്ങളൊന്നും സൃഷ്ടിച്ചിട്ടില്ല)."

    limitation_ml = (
        "ഈ വിലയിരുത്തൽ pH, കലക്കം (Turbidity), TDS എന്നിവയെ മാത്രം അടിസ്ഥാനമാക്കിയുള്ളതാണ്. "
        "സൂക്ഷ്മജീവികളോ മറ്റ് രാസമാലിന്യങ്ങളോ പരിശോധിച്ചിട്ടില്ല. ഈ റിപ്പോർട്ട് കുടിവെള്ളത്തിന്റെ പൂർണ്ണമായ സുരക്ഷ ഉറപ്പാക്കുന്നില്ല."
    )

    body_sections = ""
    if is_comparison and snapshot.get("comparison"):
        comp = snapshot["comparison"]
        assess = comp.get("comparative_assessment") or {}
        trt = comp.get("treatment_details") or {}
        outcome_raw = str(assess.get("overall_outcome", "-"))
        outcome_ml = _ML_OUTCOME_MAP.get(outcome_raw, outcome_raw)
        rows_html = ""
        for p in assess.get("parameter_comparisons", []):
            pname = _ML_PARAM_MAP.get(p.get("parameter", ""), p.get("parameter", ""))
            ost = _ML_STATUS_MAP.get(p.get("original_status", ""), p.get("original_status", ""))
            pst = _ML_STATUS_MAP.get(p.get("post_treatment_status", ""), p.get("post_treatment_status", ""))
            cdir = _ML_OUTCOME_MAP.get(p.get("change_direction", ""), p.get("change_direction", ""))
            diff_val = p.get("absolute_difference", 0)
            pct = p.get("percentage_change")
            pct_str = f"{pct}%" if pct is not None else "N/A"
            rows_html += (
                f"<tr><td><b>{esc(str(pname))}</b></td>"
                f"<td>{esc(str(p.get('original_value')))} {esc(str(p.get('unit', '')))}<br><small>{esc(str(ost))}</small></td>"
                f"<td>{esc(str(p.get('post_treatment_value')))} {esc(str(p.get('unit', '')))}<br><small>{esc(str(pst))}</small></td>"
                f"<td>{esc(str(diff_val))} ({esc(pct_str)})</td>"
                f"<td><b>{esc(str(cdir))}</b></td></tr>"
            )
        body_sections = f"""
        <div class="box info">
          <b>ശുദ്ധീകരണ വിവരങ്ങൾ:</b> {esc(str(trt.get('treatment_method', '-')))} ({esc(str(trt.get('treatment_quantity_liters', '-')))} L)
          &nbsp;|&nbsp; <b>ആകെ താരതമ്യ ഫലം:</b> {esc(outcome_ml)}
        </div>
        <h2>D. ശുദ്ധീകരണത്തിന് മുമ്പും ശേഷവുമുള്ള താരതമ്യ പട്ടിക (BIS IS 10500:2012)</h2>
        <table>
          <thead><tr><th>ഘടകം</th><th>മുമ്പ്</th><th>ശേഷം</th><th>വ്യത്യാസം / %</th><th>മാറ്റം</th></tr></thead>
          <tbody>{rows_html}</tbody>
        </table>
        """
    else:
        rows_html = ""
        for p in snapshot.get("parameters", []):
            pname = _ML_PARAM_MAP.get(p.get("parameter", ""), p.get("parameter", ""))
            st_ml = _ML_STATUS_MAP.get(p.get("status", ""), p.get("status", ""))
            perm_raw = str(p.get("permissible_limit", "-"))
            perm_ml = "ഇളവില്ല" if perm_raw == "No relaxation" else perm_raw
            rows_html += (
                f"<tr><td><b>{esc(str(pname))}</b></td>"
                f"<td>{esc(str(p.get('measured_value')))} {esc(str(p.get('unit', '')))}</td>"
                f"<td>{esc(str(p.get('acceptable_limit', '-')))}</td>"
                f"<td>{esc(perm_ml)}</td>"
                f"<td><b>{esc(str(st_ml))}</b></td></tr>"
            )
        trts = snapshot.get("actual_treatments") or []
        if trts:
            trt_html = "".join(
                f"<div class='item'><b>{esc(str(tr.get('treatment_code', '')))}</b> — "
                f"{esc(str(tr.get('treatment_method', '')))} ({esc(str(tr.get('treatment_quantity_liters', '-')))} L) "
                f"| നില: <b>{esc(str(tr.get('status', '')))}</b></div>"
                for tr in trts
            )
        else:
            trt_html = "<p>ശുദ്ധീകരണ രേഖകൾ ലഭ്യമല്ല.</p>"

        post_a = snapshot.get("post_treatment_assessment")
        if post_a and post_a.get("comparative_assessment"):
            pa_d = post_a["comparative_assessment"]
            out_ml = _ML_OUTCOME_MAP.get(pa_d.get("overall_outcome", ""), pa_d.get("overall_outcome", ""))
            bis_ml = _ML_STATUS_MAP.get(
                pa_d.get("final_post_treatment_status", ""),
                pa_d.get("final_post_treatment_status", ""),
            )
            post_html = f"<p><b>ആകെ ഫലം:</b> {esc(str(out_ml))} | <b>പുതുക്കിയ BIS നില:</b> {esc(str(bis_ml))}</p>"
        else:
            post_html = "<p>ശുദ്ധീകരണ ശേഷമുള്ള ജലപരിശോധനാ സ്ഥിരീകരണം ബാക്കിയാണ്.</p>"

        rec_items_html = "".join(
            f"<div class='item'><b>{esc(str(_ML_PARAM_MAP.get(it.get('parameter', ''), it.get('parameter', it.get('category', '')))))}:</b> "
            f"{esc(str(it.get('recommended_approach') or it.get('title', '')))} — {esc(str(it.get('guidance', '')))}</div>"
            for it in (snapshot.get("recommendation_items") or [])
        ) or "<p>പതിവ് നിരീക്ഷണം തുടരുക.</p>"

        body_sections = f"""
        <h2>പരിശോധിച്ച ഘടകങ്ങൾ (BIS IS 10500:2012)</h2>
        <table>
          <thead><tr><th>ഘടകം</th><th>അളന്നത്</th><th>സ്വീകാര്യ പരിധി</th><th>അനുവദനീയ പരിധി</th><th>നില</th></tr></thead>
          <tbody>{rows_html}</tbody>
        </table>
        <h2>A. നിർദ്ദേശിച്ച ജലശുദ്ധീകരണം</h2>
        <div class="box">{rec_items_html}</div>
        <h2>B. നടത്തിയ യഥാർത്ഥ ശുദ്ധീകരണ വിവരങ്ങൾ</h2>
        <div class="box">{trt_html}</div>
        <h2>C. ശുദ്ധീകരണ ശേഷമുള്ള വിലയിരുത്തൽ</h2>
        <div class="box">{post_html}</div>
        """

    return f"""<!doctype html>
<html lang="ml">
<head>
<meta charset="utf-8" />
<style>
  @page {{ size: A4; margin: 14mm; }}
  body {{ font-family: "Nirmala UI", "Noto Sans Malayalam", "Kartika", sans-serif; color: #0f172a; font-size: 11px; line-height: 1.5; margin: 0; }}
  .header {{ background: linear-gradient(135deg, #0284c7, #0d9488); color: #fff; padding: 14px 18px; border-radius: 10px; display: flex; justify-content: space-between; align-items: center; }}
  .header h1 {{ margin: 2px 0 0; font-size: 15px; }}
  .meta-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 6px 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-top: 10px; }}
  .status-bar {{ margin-top: 10px; padding: 9px 12px; border-radius: 8px; background: #f0f9ff; border: 1px solid #bae6fd; }}
  h2 {{ color: #0284c7; font-size: 12.5px; margin: 12px 0 6px; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 4px; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }}
  th {{ background: #0284c7; color: #fff; font-size: 10.5px; }}
  .box {{ border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #fff; }}
  .box.info {{ background: #f0f9ff; border-color: #bae6fd; margin-top: 8px; }}
  .item {{ padding: 3px 0; border-bottom: 1px dashed #e2e8f0; }}
  .item:last-child {{ border-bottom: none; }}
  .verify-box {{ margin-top: 12px; background: #fffbeb; border: 1px solid #f59e0b; border-radius: 8px; padding: 10px; display: flex; gap: 12px; align-items: center; }}
  .qr {{ width: 84px; height: 84px; background: #fff; padding: 3px; border: 1px solid #cbd5e1; border-radius: 6px; }}
  .disclaimer {{ color: #7c2d12; font-size: 10px; margin-top: 4px; }}
  .footer {{ margin-top: 10px; text-align: center; font-size: 9.5px; color: #64748b; }}
</style>
</head>
<body>
  <div class="header">
    <div>
      <div style="font-size:10px;opacity:0.9;">WaterCare AI • സ്മാർട്ട് ജലഗുണനിലവാര പരിശോധന</div>
      <h1>{esc(title_ml)}</h1>
    </div>
    <div style="text-align:right;font-size:10.5px;">
      <div><b>{esc(report_number)}</b></div>
      <div>നിർമ്മിച്ചത്: {esc(str(snapshot.get('generated_at_display', '')))}</div>
    </div>
  </div>

  <div class="meta-grid">
    <div><b>പ്രോപ്പർട്ടി ഐഡി:</b> {esc(str(snapshot.get('property_id', '-')))}</div>
    <div><b>വീടിന്റെ പേര്:</b> {esc(str(snapshot.get('house_name', '-')))}</div>
    <div><b>ഉടമ:</b> {esc(str(snapshot.get('owner_name', '-')))}</div>
    <div><b>ജലസ്രോതസ്സ്:</b> {esc(str(source_ml))}</div>
    <div style="grid-column:span 2;"><b>വിലാസം:</b> {esc(str(snapshot.get('address', '-')))}</div>
    <div><b>സാമ്പിൾ / ശുദ്ധീകരണ അളവ്:</b> {esc(str(snapshot.get('sample_quantity_liters', '-')))} L / {esc(str(snapshot.get('treatment_quantity_liters', '-')))} L</div>
    <div><b>പരിശോധിച്ച തീയതി:</b> {esc(str(snapshot.get('tested_at_display', '-')))}</div>
  </div>

  <div class="status-bar">
    <div><b>ആകെ പരിശോധനാഫലം (BIS IS 10500:2012):</b> {esc(overall_ml)}</div>
    <div style="font-size:10px;margin-top:3px;"><b>AI / ML വിവരം:</b> {ml_text}</div>
  </div>

  {body_sections}

  <div class="verify-box">
    <img class="qr" src="data:image/png;base64,{qr_b64}" alt="QR Code" />
    <div>
      <div><b>പൊതു QR റിപ്പോർട്ട് സ്ഥിരീകരണം</b></div>
      <div style="font-size:9.5px;color:#0284c7;word-break:break-all;">{esc(qr_payload_url)}</div>
      <div class="disclaimer"><b>മുന്നറിയിപ്പ്:</b> {esc(limitation_ml)}</div>
    </div>
  </div>
  <div class="footer">WaterCare AI — സ്ക്രീനിംഗ് റിപ്പോർട്ട് മാത്രം • ഔദ്യോഗിക ലബോറട്ടറി സർട്ടിഫിക്കറ്റല്ല • {esc(report_number)}</div>
</body>
</html>"""


def generate_malayalam_pdf(
    output_path: Path,
    *,
    report_number: str,
    qr_payload_url: str,
    snapshot: dict[str, Any],
    report_type: str = "SINGLE_TEST",
) -> Path:
    """Render a Malayalam PDF report with genuine complex-script OpenType shaping via headless Chromium/Edge."""
    import subprocess
    import tempfile

    output_path.parent.mkdir(parents=True, exist_ok=True)
    browser_exe = _find_chromium_binary()
    html_content = _build_malayalam_html(
        report_number=report_number,
        qr_payload_url=qr_payload_url,
        snapshot=snapshot,
        report_type=report_type,
    )

    if browser_exe:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".html", encoding="utf-8", delete=False
        ) as tmp:
            tmp.write(html_content)
            tmp_html_path = Path(tmp.name)

        try:
            cmd = [
                browser_exe,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--no-pdf-header-footer",
                f"--print-to-pdf={str(output_path.resolve())}",
                tmp_html_path.resolve().as_uri(),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
            if proc.returncode == 0 and output_path.exists() and output_path.stat().st_size > 0:
                return output_path
        finally:
            try:
                tmp_html_path.unlink(missing_ok=True)
            except Exception:
                pass

    # Fallback to ReportLab English-compatible layout if headless browser unavailable
    if report_type == "COMBINED_COMPARISON":
        return generate_combined_comparison_pdf(
            output_path,
            report_number=report_number,
            qr_payload_url=qr_payload_url,
            snapshot=snapshot,
        )
    return generate_screening_pdf(
        output_path,
        report_number=report_number,
        qr_payload_url=qr_payload_url,
        snapshot=snapshot,
    )
