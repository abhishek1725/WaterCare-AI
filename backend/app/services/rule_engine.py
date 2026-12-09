"""Independent BIS IS 10500:2012 rule-based water-quality screening engine."""

from dataclasses import asdict, dataclass
from typing import Literal

AssessmentCategory = Literal[
    "Within acceptable limits",
    "Requires attention",
    "Outside reference limits",
]

MANDATORY_LIMITATION_TEXT = (
    "Assessment is based on pH, turbidity and TDS only. "
    "Microbiological and other chemical contaminants have not been tested. "
    "This report does not establish complete drinking-water safety."
)

SEVERITY_RANK: dict[str, int] = {
    "Within acceptable limits": 0,
    "Requires attention": 1,
    "Outside reference limits": 2,
}


@dataclass(frozen=True)
class ParameterAssessment:
    parameter: str
    unit: str
    measured_value: float
    acceptable_limit: str
    permissible_limit: str
    status: AssessmentCategory
    explanation: str


@dataclass(frozen=True)
class RuleAssessmentResult:
    overall_screening_result: AssessmentCategory
    parameters: list[ParameterAssessment]
    limitation_notice: str
    standard_reference: str

    def to_dict(self) -> dict:
        return {
            "overall_screening_result": self.overall_screening_result,
            "parameters": [asdict(p) for p in self.parameters],
            "limitation_notice": self.limitation_notice,
            "standard_reference": self.standard_reference,
        }


def evaluate_ph(ph: float) -> ParameterAssessment:
    """Evaluate pH against BIS IS 10500:2012 (6.5-8.5, no relaxation)."""
    if 6.5 <= ph <= 8.5:
        status: AssessmentCategory = "Within acceptable limits"
        explanation = (
            f"Measured pH ({ph:.2f}) falls within the BIS IS 10500:2012 acceptable range "
            "of 6.5 to 8.5."
        )
    elif ph < 6.5:
        status = "Outside reference limits"
        explanation = (
            f"Measured pH ({ph:.2f}) is below the BIS acceptable minimum of 6.5 (no relaxation). "
            "Acidic water can cause pipe corrosion and metallic taste."
        )
    else:
        status = "Outside reference limits"
        explanation = (
            f"Measured pH ({ph:.2f}) exceeds the BIS acceptable maximum of 8.5 (no relaxation). "
            "Alkaline water may cause scaling, bitter taste, and reduced disinfection effectiveness."
        )

    return ParameterAssessment(
        parameter="pH",
        unit="pH units",
        measured_value=round(ph, 2),
        acceptable_limit="6.5 – 8.5",
        permissible_limit="No relaxation",
        status=status,
        explanation=explanation,
    )


def evaluate_turbidity(turbidity_ntu: float) -> ParameterAssessment:
    """Evaluate Turbidity against BIS IS 10500:2012 (1 NTU acceptable, 5 NTU permissible)."""
    if turbidity_ntu <= 1.0:
        status: AssessmentCategory = "Within acceptable limits"
        explanation = (
            f"Measured turbidity ({turbidity_ntu:.2f} NTU) is within the BIS acceptable limit "
            "of 1.0 NTU."
        )
    elif turbidity_ntu <= 5.0:
        status = "Requires attention"
        explanation = (
            f"Measured turbidity ({turbidity_ntu:.2f} NTU) is above the acceptable limit (1 NTU) "
            "but within the permissible relaxation limit (5 NTU) in the absence of an alternate source."
        )
    else:
        status = "Outside reference limits"
        explanation = (
            f"Measured turbidity ({turbidity_ntu:.2f} NTU) exceeds the BIS permissible limit of 5 NTU. "
            "Suspended particulates reduce clarity and may interfere with disinfection."
        )

    return ParameterAssessment(
        parameter="Turbidity",
        unit="NTU",
        measured_value=round(turbidity_ntu, 2),
        acceptable_limit="1 NTU",
        permissible_limit="5 NTU",
        status=status,
        explanation=explanation,
    )


def evaluate_tds(tds_ppm: float) -> ParameterAssessment:
    """Evaluate TDS against BIS IS 10500:2012 (500 mg/L acceptable, 2,000 mg/L permissible)."""
    if tds_ppm <= 500.0:
        status: AssessmentCategory = "Within acceptable limits"
        explanation = (
            f"Measured TDS ({tds_ppm:.1f} ppm / mg/L) is within the BIS acceptable limit "
            "of 500 mg/L."
        )
    elif tds_ppm <= 2000.0:
        status = "Requires attention"
        explanation = (
            f"Measured TDS ({tds_ppm:.1f} ppm / mg/L) is above the acceptable palatability limit "
            "(500 mg/L) but within the BIS permissible limit (2,000 mg/L). Elevated TDS alone does "
            "not automatically prove a direct health hazard; however, taste, mineral scaling, and "
            "specific dissolved ions should be checked if needed."
        )
    else:
        status = "Outside reference limits"
        explanation = (
            f"Measured TDS ({tds_ppm:.1f} ppm / mg/L) exceeds the BIS permissible limit of "
            "2,000 mg/L. High dissolved solids affect palatability and plumbing and warrant "
            "laboratory ionic composition testing and treatment evaluation."
        )

    return ParameterAssessment(
        parameter="TDS",
        unit="ppm (mg/L)",
        measured_value=round(tds_ppm, 1),
        acceptable_limit="500 mg/L",
        permissible_limit="2,000 mg/L",
        status=status,
        explanation=explanation,
    )


def assess_water_quality(ph: float, turbidity_ntu: float, tds_ppm: float) -> RuleAssessmentResult:
    """Run independent BIS IS 10500:2012 screening across pH, turbidity, and TDS."""
    assessments = [
        evaluate_ph(ph),
        evaluate_turbidity(turbidity_ntu),
        evaluate_tds(tds_ppm),
    ]
    worst = max(assessments, key=lambda item: SEVERITY_RANK[item.status])
    return RuleAssessmentResult(
        overall_screening_result=worst.status,
        parameters=assessments,
        limitation_notice=MANDATORY_LIMITATION_TEXT,
        standard_reference="BIS IS 10500:2012 (Drinking Water Specification - Screening Reference)",
    )
