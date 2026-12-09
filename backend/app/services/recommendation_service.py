"""Quantity-aware and water-source-aware water quality recommendation service.

Generates clear, practical, non-prescriptive guidance based on BIS IS 10500:2012
screening findings without fabricating arbitrary chemical dosages or claiming that
filtration removes dissolved solids (TDS).
"""

from dataclasses import asdict, dataclass
from typing import Any

from app.services.rule_engine import RuleAssessmentResult


@dataclass(frozen=True)
class RecommendationItem:
    category: str
    severity: str
    parameter: str
    measured_value: str
    reference_limits: str
    title: str
    recommended_approach: str
    treatment_objective: str
    guidance: str
    precautions: str
    treatment_context: str


@dataclass(frozen=True)
class RecommendationOutput:
    overall_category: str
    treatment_quantity_liters: float
    requires_lab_testing: bool
    summary: str
    items: list[dict[str, Any]]


def generate_recommendations(
    assessment: RuleAssessmentResult,
    *,
    ph: float,
    turbidity_ntu: float,
    tds_ppm: float,
    treatment_quantity_liters: float,
    water_source: str = "",
) -> RecommendationOutput:
    """Build actionable, non-prescriptive recommendations informed by volume and water source."""
    items: list[RecommendationItem] = []
    abnormal_params = [
        p for p in assessment.parameters if p.status != "Within acceptable limits"
    ]
    outside_params = [
        p for p in assessment.parameters if p.status == "Outside reference limits"
    ]

    volume_label = f"{treatment_quantity_liters:g} L"
    source_note = f" Source context: {water_source}." if water_source else ""

    # 1. Turbidity guidance
    if turbidity_ntu > 5.0:
        items.append(
            RecommendationItem(
                category="High Turbidity",
                severity="high",
                parameter="Turbidity",
                measured_value=f"{turbidity_ntu:.2f} NTU",
                reference_limits="Acceptable: 1 NTU | Permissible: 5 NTU",
                title="Sedimentation and multi-stage particulate filtration advised",
                recommended_approach="Plain sedimentation followed by sand/sediment pre-filtration",
                treatment_objective="Reduce suspended particulate matter toward <= 1 NTU acceptable clarity.",
                guidance=(
                    f"Turbidity ({turbidity_ntu:.2f} NTU) exceeds the 5 NTU BIS permissible limit.{source_note} "
                    "Allow suspended solids to settle before passing water through clean cloth, sand, or "
                    "cartridge sediment filtration. Follow with validated boiling or disinfection before consumption "
                    "and inspect the source or storage tank for silt ingress."
                ),
                precautions=(
                    "Physical sediment filtration reduces suspended particles only; it does NOT remove dissolved "
                    "contaminants such as TDS, heavy metals, or chemical ions. Do not apply chemical coagulants "
                    "without a validated procedure, and retest water quality after treatment."
                ),
                treatment_context=(
                    f"Batch volume recorded: {volume_label}. Maintain clean filter media to prevent bacterial growth."
                ),
            )
        )
    elif turbidity_ntu > 1.0:
        items.append(
            RecommendationItem(
                category="Elevated Turbidity",
                severity="medium",
                parameter="Turbidity",
                measured_value=f"{turbidity_ntu:.2f} NTU",
                reference_limits="Acceptable: 1 NTU | Permissible: 5 NTU",
                title="Pre-filtration and storage tank inspection",
                recommended_approach="5-micron sediment pre-filtration and tank desilting",
                treatment_objective="Lower turbidity from the permissible relaxation band into <= 1 NTU acceptable range.",
                guidance=(
                    f"Turbidity ({turbidity_ntu:.2f} NTU) is above the 1 NTU acceptable limit but within the "
                    f"5 NTU permissible relaxation limit.{source_note} Use a clean sediment pre-filter and inspect "
                    "storage tanks or supply lines for accumulated silt."
                ),
                precautions=(
                    "Particulate filtration does NOT remove dissolved solids (TDS) or guarantee microbiological safety. "
                    "Perform a post-treatment retest after filter maintenance or tank cleaning."
                ),
                treatment_context=(
                    f"Prepared for {volume_label} batch context; clean or replace sediment cartridges periodically."
                ),
            )
        )

    # 2. pH guidance
    if ph < 6.5:
        items.append(
            RecommendationItem(
                category="Low pH (Acidic)",
                severity="high",
                parameter="pH",
                measured_value=f"{ph:.2f}",
                reference_limits="Acceptable: 6.5 – 8.5 | Permissible: No relaxation",
                title="Acidic pH correction and plumbing corrosion check",
                recommended_approach="Certified calcite neutralizing media / professional pH assessment",
                treatment_objective="Raise pH into the BIS IS 10500:2012 acceptable range of 6.5 to 8.5.",
                guidance=(
                    f"Measured pH ({ph:.2f}) is below 6.5 (no BIS relaxation).{source_note} Acidic water can corrode "
                    "metallic plumbing and leach copper, iron, or lead. Evaluate certified neutralizing media filtration "
                    "and request accredited laboratory testing for dissolved metals."
                ),
                precautions=(
                    "Do not add unmeasured alkaline chemicals manually. Post-treatment pH must be retested to verify "
                    "it remains within 6.5–8.5 without over-alkalizing."
                ),
                treatment_context=(
                    f"Target treatment volume: {volume_label}. Arbitrary chemical pH dosing is not generated automatically."
                ),
            )
        )
    elif ph > 8.5:
        items.append(
            RecommendationItem(
                category="High pH (Alkaline)",
                severity="high",
                parameter="pH",
                measured_value=f"{ph:.2f}",
                reference_limits="Acceptable: 6.5 – 8.5 | Permissible: No relaxation",
                title="Alkaline pH and disinfection effectiveness assessment",
                recommended_approach="Source investigation and professional pH-balancing / membrane review",
                treatment_objective="Bring pH back within the BIS 6.5–8.5 acceptable range.",
                guidance=(
                    f"Measured pH ({ph:.2f}) exceeds 8.5 (no BIS relaxation).{source_note} High pH lowers chlorine "
                    "disinfection efficiency and causes mineral scaling. Check for cement tank leaching or alkaline "
                    "groundwater strata and obtain professional water-treatment assessment."
                ),
                precautions=(
                    "Never add unverified acids to drinking-water storage. Retest water after corrective action and "
                    "confirm with laboratory analysis before consumption."
                ),
                treatment_context=(
                    f"Target treatment volume: {volume_label}. Avoid unvalidated chemical additions."
                ),
            )
        )

    # 3. TDS guidance
    if tds_ppm > 2000.0:
        items.append(
            RecommendationItem(
                category="Very High TDS",
                severity="high",
                parameter="TDS",
                measured_value=f"{tds_ppm:.1f} ppm",
                reference_limits="Acceptable: 500 mg/L | Permissible: 2,000 mg/L",
                title="Membrane desalination (RO) evaluation and laboratory ion testing",
                recommended_approach="Reverse Osmosis (RO) membrane treatment or alternate low-TDS source blending",
                treatment_objective="Reduce dissolved mineral solids below the 2,000 mg/L permissible limit (ideally <= 500 mg/L).",
                guidance=(
                    f"Measured TDS ({tds_ppm:.1f} ppm) exceeds the 2,000 mg/L BIS permissible limit.{source_note} "
                    "Standard sediment or carbon filtration cannot remove dissolved salts; evaluate an RO membrane "
                    "system or blending with a lower-TDS source, and test in a lab for hardness, chloride, fluoride, "
                    "nitrate, and arsenic."
                ),
                precautions=(
                    "Basic physical/carbon filtration does NOT reduce TDS. Even after RO treatment, retest TDS and "
                    "verify microbiological safety before declaring water fit for drinking."
                ),
                treatment_context=(
                    f"Planned treatment quantity: {volume_label}. Ensure RO membrane recovery and reject lines are properly maintained."
                ),
            )
        )
    elif tds_ppm > 500.0:
        items.append(
            RecommendationItem(
                category="Moderate-to-High TDS",
                severity="medium",
                parameter="TDS",
                measured_value=f"{tds_ppm:.1f} ppm",
                reference_limits="Acceptable: 500 mg/L | Permissible: 2,000 mg/L",
                title="Palatability monitoring and optional dissolved-ion screening",
                recommended_approach="Point-of-use RO (if taste/scaling occurs) & periodic ion testing",
                treatment_objective="Monitor dissolved solids within BIS permissible limits (<= 2,000 mg/L) and verify mineral composition.",
                guidance=(
                    f"Measured TDS ({tds_ppm:.1f} ppm) is above the 500 mg/L acceptable palatability limit but within "
                    f"the 2,000 mg/L BIS permissible limit.{source_note} Elevated TDS alone does not automatically prove "
                    "a direct health hazard, though taste or scaling may occur."
                ),
                precautions=(
                    "Sediment or activated carbon filters do NOT remove dissolved TDS. Avoid unnecessary chemical additives "
                    "and perform laboratory ion screening if specific contaminants (fluoride, nitrate, arsenic) are suspected."
                ),
                treatment_context=(
                    f"Batch volume noted: {volume_label}. Track seasonal borewell/well TDS changes."
                ),
            )
        )

    # 4. Multiple abnormal parameters
    if len(abnormal_params) >= 2:
        items.append(
            RecommendationItem(
                category="Multiple Parameters Flagged",
                severity="high" if outside_params else "medium",
                parameter="Multiple Parameters",
                measured_value=", ".join(f"{p.parameter}: {p.measured_value}" for p in abnormal_params),
                reference_limits="BIS IS 10500:2012 multi-parameter review",
                title="Multi-barrier treatment planning & accredited laboratory verification",
                recommended_approach="Sequential pre-filtration + targeted correction + laboratory confirmation",
                treatment_objective="Address combined physical and chemical deviations prior to consumption.",
                guidance=(
                    f"{len(abnormal_params)} parameters fell outside BIS acceptable limits.{source_note} "
                    "Combined deviations require a staged approach (e.g., sediment removal before membrane or disinfection) "
                    "and accredited laboratory testing."
                ),
                precautions=(
                    "Do not assume water is safe after single-stage treatment. Keep untreated or partially treated water "
                    "separate from drinking supply until post-treatment testing and lab checks confirm."
                ),
                treatment_context=(
                    f"Reference batch size: {volume_label}. Retest after completing all planned treatment stages."
                ),
            )
        )

    # 5. All acceptable -> explicitly DO NOT recommend corrective treatment
    if not abnormal_params:
        items.append(
            RecommendationItem(
                category="No Treatment Required",
                severity="low",
                parameter="None",
                measured_value=f"pH {ph:.2f}, Turbidity {turbidity_ntu:.2f} NTU, TDS {tds_ppm:.1f} ppm",
                reference_limits="All within BIS IS 10500:2012 acceptable limits",
                title="No corrective physical-chemical treatment recommended",
                recommended_approach="Routine hygiene & periodic monitoring only",
                treatment_objective="Maintain clean storage and continue periodic screening.",
                guidance=(
                    f"pH, turbidity, and TDS are all within BIS IS 10500:2012 acceptable limits.{source_note} "
                    "No corrective treatment is indicated for these three physical-chemical parameters."
                ),
                precautions=(
                    "Meeting pH, turbidity, and TDS acceptable limits does NOT establish complete drinking-water safety. "
                    "Microbiological pathogens and unmeasured chemical contaminants are not tested here; maintain tank hygiene "
                    "and schedule periodic accredited laboratory checks."
                ),
                treatment_context=(
                    f"Batch context recorded for {volume_label}. No treatment chemicals or dosing advised."
                ),
            )
        )

    requires_lab_testing = len(outside_params) > 0 or len(abnormal_params) >= 2

    if assessment.overall_screening_result == "Within acceptable limits":
        summary = (
            f"All three screened parameters are within BIS acceptable limits for the "
            f"{volume_label} batch context. No corrective treatment is required; maintain routine hygiene and periodic lab checks."
        )
    elif assessment.overall_screening_result == "Requires attention":
        summary = (
            f"One or more parameters fall in the BIS permissible relaxation range for the "
            f"{volume_label} batch context. Review recommended preliminary filtration and retest after any treatment."
        )
    else:
        summary = (
            f"At least one parameter is outside BIS reference limits for the {volume_label} "
            f"batch context. Avoid arbitrary chemical dosing, perform appropriate treatment, retest, and obtain accredited laboratory assessment."
        )

    return RecommendationOutput(
        overall_category=assessment.overall_screening_result,
        treatment_quantity_liters=round(treatment_quantity_liters, 2),
        requires_lab_testing=requires_lab_testing,
        summary=summary,
        items=[asdict(item) for item in items],
    )
