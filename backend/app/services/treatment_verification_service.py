"""Intelligent Treatment Verification Engine and Recommendation Context Service.

Connects BIS IS 10500:2012 recommendations with actual treatment records to:
- Present the original recommendation snapshot cleanly
- Detect treatment method, target parameter, material, volume, unit, and dosage mismatches
- Catch typos and small user-entry mistakes without silently rewriting user data
- Enforce water safety rules (e.g., no chlorination dosage calculation from pH/turbidity/TDS alone,
  no chemical mixing, sediment filtration does not reduce TDS)
- Keep verification strictly rule-based (never delegating verification decisions to the RF model)
"""

from __future__ import annotations

import difflib
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Optional

from app.models.entities import WaterTest

TREATMENT_METHODS = [
    "Sediment Filtration",
    "Boiling",
    "Activated Carbon Filtration",
    "RO Membrane Filtration",
    "UV Disinfection",
    "Chlorination",
    "pH Neutralization Media",
    "Multi-Stage Filtration",
    "Routine Monitoring Only",
    "Other",
]

ALLOWED_MATERIAL_UNITS = [
    "cartridges",
    "units",
    "kg",
    "g",
    "L",
    "mL",
    "tablets",
    "cycles",
    "hours",
    "layers",
]

# Controlled catalog of recognized treatment materials & safe validation metadata
MATERIAL_CATALOG: list[dict[str, Any]] = [
    {
        "id": "sediment_cartridge_5um",
        "canonical_name": "5-micron sediment cartridge",
        "aliases": [
            "5 micron sediment cartridge",
            "5-micron filter",
            "sediment filter",
            "sediment cartridge",
            "spun polypropylene filter",
            "pp sediment cartridge",
        ],
        "compatible_methods": ["Sediment Filtration", "Multi-Stage Filtration"],
        "compatible_parameters": ["Turbidity", "Multiple Parameters", "General"],
        "allowed_units": ["cartridges", "units"],
        "dosage_validated": True,
        "dosage_note": "Mechanical filter element: 1 cartridge rated per housing/batch flow.",
        "min_qty": 1.0,
        "max_qty_per_1000l": 10.0,
    },
    {
        "id": "sand_gravel_media",
        "canonical_name": "Sand/gravel filter media",
        "aliases": ["sand filter", "rapid sand", "gravel media", "clean sand", "cloth and sand"],
        "compatible_methods": ["Sediment Filtration", "Multi-Stage Filtration"],
        "compatible_parameters": ["Turbidity", "Multiple Parameters"],
        "allowed_units": ["kg", "g", "L", "layers"],
        "dosage_validated": False,
        "dosage_note": "Follow vessel manufacturer bed-depth specification; backwash before service.",
        "min_qty": 0.25,
        "max_qty_per_1000l": 500.0,
    },
    {
        "id": "clean_filter_cloth",
        "canonical_name": "Clean filter cloth",
        "aliases": ["filter cloth", "cotton cloth", "muslin cloth", "mesh strainer"],
        "compatible_methods": ["Sediment Filtration"],
        "compatible_parameters": ["Turbidity", "General"],
        "allowed_units": ["units", "layers"],
        "dosage_validated": True,
        "dosage_note": "Preliminary coarse particulate straining only; follow with disinfection.",
        "min_qty": 1.0,
        "max_qty_per_1000l": 20.0,
    },
    {
        "id": "activated_carbon_gac",
        "canonical_name": "Activated carbon (GAC) cartridge",
        "aliases": ["activated carbon", "gac", "carbon block", "carbon filter", "charcoal filter"],
        "compatible_methods": ["Activated Carbon Filtration", "Multi-Stage Filtration"],
        "compatible_parameters": ["Turbidity", "Multiple Parameters", "General"],
        "allowed_units": ["cartridges", "units", "kg", "g"],
        "dosage_validated": False,
        "dosage_note": "Follow cartridge contact rating; does not remove dissolved mineral TDS.",
        "min_qty": 0.1,
        "max_qty_per_1000l": 50.0,
    },
    {
        "id": "ro_membrane",
        "canonical_name": "Reverse Osmosis (RO) membrane",
        "aliases": ["ro membrane", "tfc membrane", "desalination membrane", "ro filter", "ro unit"],
        "compatible_methods": ["RO Membrane Filtration", "Multi-Stage Filtration"],
        "compatible_parameters": ["TDS", "Multiple Parameters", "pH"],
        "allowed_units": ["units", "cartridges"],
        "dosage_validated": True,
        "dosage_note": "Physical membrane separation rated per system recovery; verify reject line & retest TDS.",
        "min_qty": 1.0,
        "max_qty_per_1000l": 6.0,
    },
    {
        "id": "calcite_media",
        "canonical_name": "Certified calcite neutralizing media",
        "aliases": ["calcite", "calcite media", "calcium carbonate media", "corosex", "neutralizing media"],
        "compatible_methods": ["pH Neutralization Media", "Multi-Stage Filtration"],
        "compatible_parameters": ["pH", "Multiple Parameters"],
        "allowed_units": ["kg", "g"],
        "dosage_validated": False,
        "dosage_note": "Media bed sizing depends on flow rate, alkalinity, and pH; manufacturer check required.",
        "min_qty": 0.1,
        "max_qty_per_1000l": 100.0,
    },
    {
        "id": "uv_lamp_assembly",
        "canonical_name": "UV lamp / quartz chamber",
        "aliases": ["uv lamp", "uv chamber", "uv sterilizer", "quartz sleeve"],
        "compatible_methods": ["UV Disinfection", "Multi-Stage Filtration"],
        "compatible_parameters": ["General", "Multiple Parameters"],
        "allowed_units": ["units", "cycles", "hours"],
        "dosage_validated": False,
        "dosage_note": "Requires clear water (turbidity <= 1 NTU) and rated UV fluence; inspect sleeve clarity.",
        "min_qty": 1.0,
        "max_qty_per_1000l": 100.0,
    },
    {
        "id": "boiling_vessel",
        "canonical_name": "Clean boiling vessel / rolling boil",
        "aliases": ["boiling vessel", "rolling boil", "kettle", "heat treatment", "boiling"],
        "compatible_methods": ["Boiling"],
        "compatible_parameters": ["General", "Multiple Parameters"],
        "allowed_units": ["cycles", "units", "hours"],
        "dosage_validated": True,
        "dosage_note": "Bring clear water to a rolling boil for >= 1 minute (disinfection only; concentrates TDS).",
        "min_qty": 1.0,
        "max_qty_per_1000l": 500.0,
    },
    {
        "id": "sodium_hypochlorite",
        "canonical_name": "Sodium hypochlorite solution",
        "aliases": ["sodium hypochlorite", "bleach", "liquid chlorine", "chlorine solution", "hypochlorite"],
        "compatible_methods": ["Chlorination"],
        "compatible_parameters": ["General", "Multiple Parameters"],
        "allowed_units": ["mL", "L"],
        "dosage_validated": False,
        "dosage_note": (
            "Not validated: chlorination dosage cannot be calculated from pH, turbidity, and TDS alone; "
            "requires chlorine demand, contact time, and residual chlorine measurement."
        ),
        "min_qty": 0.5,
        "max_qty_per_1000l": 2000.0,
    },
    {
        "id": "chlorine_tablets",
        "canonical_name": "Calcium hypochlorite / chlorine tablets",
        "aliases": ["chlorine tablet", "chlorine tablets", "halazone", "nadcc", "bleaching powder"],
        "compatible_methods": ["Chlorination"],
        "compatible_parameters": ["General", "Multiple Parameters"],
        "allowed_units": ["tablets", "g"],
        "dosage_validated": False,
        "dosage_note": (
            "Not validated: tablet dosage cannot be safely inferred from pH, turbidity, and TDS alone; "
            "follow validated instructions and test free residual chlorine."
        ),
        "min_qty": 1.0,
        "max_qty_per_1000l": 200.0,
    },
]

# Keywords indicating unsafe or unrelated chemical additions / mixing
CHEMICAL_MIXING_PATTERNS = [
    r"\bmix(?:ed|ing)?\b.*\b(acid|bleach|chlorine|chemical|alum|lime)\b",
    r"\b(bleach|chlorine|hypochlorite)\b.*\b(acid|vinegar|ammonia|hydrochloric|sulfuric)\b",
    r"\b(acid|vinegar|ammonia|hydrochloric|sulfuric)\b.*\b(bleach|chlorine|hypochlorite)\b",
]


def _normalize(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().lower())


def get_material_catalog_for_client() -> dict[str, Any]:
    return {
        "methods": TREATMENT_METHODS,
        "units": ALLOWED_MATERIAL_UNITS,
        "materials": [
            {
                "id": m["id"],
                "name": m["canonical_name"],
                "compatible_methods": m["compatible_methods"],
                "compatible_parameters": m["compatible_parameters"],
                "allowed_units": m["allowed_units"],
                "dosage_validated": m["dosage_validated"],
                "dosage_note": m["dosage_note"],
            }
            for m in MATERIAL_CATALOG
        ],
    }


def _match_material_from_catalog(raw_name: str) -> tuple[Optional[dict[str, Any]], Optional[str], Optional[str]]:
    """Return (exact_or_alias_match, typo_suggestion, match_kind)."""
    norm = _normalize(raw_name)
    if not norm:
        return None, None, None

    # Exact canonical or alias substring match
    for entry in MATERIAL_CATALOG:
        if norm == _normalize(entry["canonical_name"]):
            return entry, None, "exact"
        for alias in entry["aliases"]:
            if norm == alias or alias in norm or norm in alias:
                return entry, None, "alias"

    # Fuzzy typo detection across canonical names & aliases
    candidates: list[tuple[str, dict[str, Any]]] = []
    for entry in MATERIAL_CATALOG:
        candidates.append((_normalize(entry["canonical_name"]), entry))
        for alias in entry["aliases"]:
            candidates.append((alias, entry))

    candidate_strings = [c[0] for c in candidates]
    close = difflib.get_close_matches(norm, candidate_strings, n=1, cutoff=0.68)
    if close:
        best = close[0]
        for s, entry in candidates:
            if s == best:
                return None, entry["canonical_name"], "typo_suggestion"

    return None, None, "custom"


def get_recommendation_context_for_test(test: WaterTest) -> dict[str, Any]:
    """Build structured System Recommended Treatment view directly from persisted test & recommendation."""
    rec = test.recommendation
    reading = test.reading
    items: list[dict[str, Any]] = rec.items if rec and rec.items else []

    flagged_params: list[str] = []
    summary_dict = test.rule_assessment_summary or {}
    for p in summary_dict.get("parameters", []):
        if p.get("status") != "Within acceptable limits":
            flagged_params.append(p.get("parameter", ""))

    # Determine expected methods & materials strictly from actual BIS findings + stored recommendation items
    recommended_methods: list[str] = []
    recommended_materials: list[str] = []
    conditions: list[str] = []

    if not flagged_params:
        target_parameter = "None"
        primary_method = "Routine Monitoring Only"
        recommended_methods = ["Routine Monitoring Only"]
        recommended_materials = []
        recommended_dosage_text = "Not specified in recommendation (all screened parameters within BIS acceptable limits)."
        instructions = rec.summary if rec else "No corrective physical-chemical treatment recommended."
        conditions.append("Meeting pH, turbidity, and TDS acceptable limits does not prove complete drinking-water safety.")
    else:
        for param in flagged_params:
            if param == "Turbidity":
                recommended_methods.extend(["Sediment Filtration", "Multi-Stage Filtration"])
                recommended_materials.extend(
                    ["5-micron sediment cartridge", "Sand/gravel filter media", "Clean filter cloth"]
                )
            elif param == "pH":
                ph_val = reading.ph if reading else 7.0
                if ph_val < 6.5:
                    recommended_methods.extend(["pH Neutralization Media", "Multi-Stage Filtration"])
                    recommended_materials.append("Certified calcite neutralizing media")
                else:
                    recommended_methods.extend(["RO Membrane Filtration", "Multi-Stage Filtration"])
                    recommended_materials.append("Reverse Osmosis (RO) membrane")
            elif param == "TDS":
                recommended_methods.extend(["RO Membrane Filtration", "Multi-Stage Filtration"])
                recommended_materials.append("Reverse Osmosis (RO) membrane")

        # Deduplicate preserving order
        recommended_methods = list(dict.fromkeys(recommended_methods))
        recommended_materials = list(dict.fromkeys(recommended_materials))
        target_parameter = flagged_params[0] if len(flagged_params) == 1 else "Multiple Parameters"
        primary_method = (
            "Multi-Stage Filtration" if len(flagged_params) > 1 else recommended_methods[0]
        )
        recommended_dosage_text = (
            "Not specified in recommendation (use certified mechanical filter/media per manufacturer rating; "
            "no chemical dosage calculated automatically)."
        )
        instructions = rec.summary if rec else "Perform targeted physical/membrane treatment and retest."
        for it in items:
            if it.get("precautions"):
                conditions.append(str(it["precautions"]))

    if not items:
        instructions = instructions or "Not specified in recommendation."

    return {
        "recommendation_id": str(rec.id) if rec else None,
        "recommendation_date": rec.created_at.isoformat() if rec else test.tested_at.isoformat(),
        "test_id": str(test.id),
        "test_code": test.test_code,
        "overall_screening_result": test.overall_screening_result,
        "no_treatment_required": len(flagged_params) == 0,
        "flagged_parameters": flagged_params,
        "target_parameter": target_parameter,
        "recommended_method": primary_method,
        "recommended_methods": recommended_methods,
        "recommended_materials": recommended_materials,
        "recommended_materials_display": (
            ", ".join(recommended_materials) if recommended_materials else "Not specified in recommendation."
        ),
        "recommended_quantity_or_dosage": recommended_dosage_text,
        "applicable_water_volume_liters": float(
            rec.treatment_quantity_liters if rec else test.treatment_quantity_liters
        ),
        "instructions": instructions,
        "conditions": list(dict.fromkeys(conditions)),
        "items": items,
    }


@dataclass
class VerificationResult:
    verification_status: str
    verification_score: int
    summary: str
    mismatch_banner: Optional[str]
    checks: list[dict[str, Any]]
    warnings: list[str]
    blocking_errors: list[str]
    suggestions: list[str]
    requires_acknowledgement: bool
    normalized_material_name: str
    dosage_validated: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "verification_status": self.verification_status,
            "verification_score": self.verification_score,
            "summary": self.summary,
            "mismatch_banner": self.mismatch_banner,
            "checks": self.checks,
            "warnings": self.warnings,
            "blocking_errors": self.blocking_errors,
            "suggestions": self.suggestions,
            "requires_acknowledgement": self.requires_acknowledgement,
            "normalized_material_name": self.normalized_material_name,
            "dosage_validated": self.dosage_validated,
        }


def verify_treatment_against_recommendation(
    *,
    test: WaterTest,
    treatment_method: str,
    target_parameter: str,
    water_volume_liters: float,
    treatment_date: Optional[datetime],
    status: str,
    material_name: str = "",
    materials_used: str = "",
    material_quantity: Optional[float] = None,
    material_unit: str = "",
    performed_by: str = "",
    treatment_description: str = "",
    has_supporting_document: bool = False,
) -> VerificationResult:
    """Pure rule-based verification engine comparing actual treatment inputs to original recommendation."""
    ctx = get_recommendation_context_for_test(test)
    rec_methods: list[str] = ctx["recommended_methods"]
    rec_materials: list[str] = ctx["recommended_materials"]
    rec_target: str = ctx["target_parameter"]
    rec_volume: float = ctx["applicable_water_volume_liters"]
    flagged_params: list[str] = ctx["flagged_parameters"]
    reading = test.reading

    effective_material = (material_name or materials_used or "").strip()
    norm_method = (treatment_method or "").strip()
    norm_target = (target_parameter or "General").strip()
    norm_unit = (material_unit or "").strip()

    checks: list[dict[str, Any]] = []
    warnings: list[str] = []
    blocking_errors: list[str] = []
    suggestions: list[str] = []
    mismatch_reasons: list[str] = []

    # 0. Safety check: Chemical mixing detection
    combined_text = f"{norm_method} {effective_material} {treatment_description}".lower()
    for pat in CHEMICAL_MIXING_PATTERNS:
        if re.search(pat, combined_text):
            blocking_errors.append(
                "Safety block: Mixing water-treatment chemicals (such as bleach/chlorine with acids) "
                "is hazardous and not permitted."
            )
            break

    # 1. Treatment Method Check
    if not norm_method:
        checks.append({
            "check": "Treatment method",
            "result": "Missing",
            "severity": "error",
            "detail": "Treatment method cannot be empty.",
        })
        blocking_errors.append("Treatment method is required.")
    elif ctx["no_treatment_required"] and norm_method != "Routine Monitoring Only":
        checks.append({
            "check": "Treatment method",
            "result": "Mismatch",
            "severity": "warning",
            "detail": (
                f"Entered '{norm_method}', whereas all screened BIS parameters were already within "
                "acceptable limits (no corrective treatment was recommended)."
            ),
        })
        mismatch_reasons.append(
            f"All parameters in test {test.test_code} were within BIS acceptable limits, so corrective treatment '{norm_method}' was not recommended."
        )
    elif norm_method in rec_methods:
        checks.append({
            "check": "Treatment method",
            "result": "Match",
            "severity": "ok",
            "detail": f"'{norm_method}' aligns with recommended method(s): {', '.join(rec_methods)}.",
        })
    else:
        # Check domain-specific incompatibilities
        detail = f"Entered method '{norm_method}' differs from recommended approach ({', '.join(rec_methods)})."
        if norm_method == "Sediment Filtration" and "TDS" in flagged_params and "Turbidity" not in flagged_params:
            detail = (
                "Sediment filtration removes suspended particulates only and does NOT remove dissolved TDS. "
                "RO membrane treatment or low-TDS blending is needed for elevated TDS."
            )
        elif norm_method == "Boiling" and "TDS" in flagged_params:
            detail = (
                "Boiling disinfects biological pathogens only and slightly concentrates dissolved solids (TDS); "
                "it will not reduce TDS or correct chemical pH."
            )
        elif norm_method == "Chlorination":
            detail = (
                f"Entered 'Chlorination', whereas recommendation for {test.test_code} advised "
                f"{', '.join(rec_methods)}. Chlorination alone does not fix turbidity, TDS, or abnormal pH."
            )
        checks.append({
            "check": "Treatment method",
            "result": "Mismatch",
            "severity": "warning",
            "detail": detail,
        })
        mismatch_reasons.append(detail)
        suggestions.append(f"Consider using recommended method: {ctx['recommended_method']}.")

    # 2. Target Parameter Check
    if norm_target == rec_target or (
        rec_target == "Multiple Parameters" and norm_target in flagged_params
    ) or (norm_target == "Multiple Parameters" and len(flagged_params) >= 1):
        checks.append({
            "check": "Target parameter",
            "result": "Match",
            "severity": "ok",
            "detail": f"Target parameter '{norm_target}' corresponds to test findings.",
        })
    elif ctx["no_treatment_required"] and norm_target in ("None", "General"):
        checks.append({
            "check": "Target parameter",
            "result": "Match",
            "severity": "ok",
            "detail": "Routine monitoring target matches acceptable baseline.",
        })
    else:
        detail = (
            f"Target parameter '{norm_target}' does not match the flagged parameter(s) "
            f"({', '.join(flagged_params) if flagged_params else 'None'}) from test {test.test_code}."
        )
        checks.append({
            "check": "Target parameter",
            "result": "Mismatch",
            "severity": "warning",
            "detail": detail,
        })
        mismatch_reasons.append(detail)
        suggestions.append(f"Update Target Parameter to '{rec_target}'.")

    # 3. Material Verification & Typo Check
    catalog_entry, typo_suggestion, match_kind = _match_material_from_catalog(effective_material)
    if not effective_material:
        is_req = status in ("COMPLETED", "COMPLETED_VERIFIED") and norm_method != "Boiling"
        checks.append({
            "check": "Material",
            "result": "Missing",
            "severity": "warning" if is_req else "info",
            "detail": "No treatment material or equipment entered.",
        })
        if is_req:
            warnings.append("Materials / equipment used should be specified when completing treatment.")
            suggestions.append(
                f"Specify actual material used (recommended: {ctx['recommended_materials_display']})."
            )
    elif typo_suggestion:
        checks.append({
            "check": "Material",
            "result": "Typo / Verification Warning",
            "severity": "warning",
            "detail": f"Entered '{effective_material}' appears to have a spelling variation.",
        })
        warnings.append(f"Possible typo in material name '{effective_material}'. Did you mean '{typo_suggestion}'?")
        suggestions.append(f"Suggested correction (verify before applying): '{typo_suggestion}'.")
    elif catalog_entry:
        canon = catalog_entry["canonical_name"]
        method_ok = (not norm_method) or norm_method == "Other" or (norm_method in catalog_entry["compatible_methods"])
        rec_ok = (not rec_materials) or (canon in rec_materials)
        if method_ok and rec_ok:
            checks.append({
                "check": "Material",
                "result": "Match",
                "severity": "ok",
                "detail": f"'{canon}' matches the recommended material guidance.",
            })
        elif not method_ok:
            detail = (
                f"Material '{canon}' is normally used for {', '.join(catalog_entry['compatible_methods'])}, "
                f"not '{norm_method}'."
            )
            checks.append({
                "check": "Material",
                "result": "Mismatch",
                "severity": "warning",
                "detail": detail,
            })
            mismatch_reasons.append(detail)
        else:
            detail = (
                f"Entered material '{canon}' does not match recommended materials ({ctx['recommended_materials_display']})."
            )
            checks.append({
                "check": "Material",
                "result": "Mismatch",
                "severity": "warning",
                "detail": detail,
            })
            mismatch_reasons.append(detail)
            if rec_materials:
                suggestions.append(f"Recommended materials for this test: {', '.join(rec_materials)}.")
    else:
        # Custom unrecognized material
        if rec_materials:
            detail = (
                f"Custom material '{effective_material}' could not be matched to recommended materials "
                f"({ctx['recommended_materials_display']})."
            )
            checks.append({
                "check": "Material",
                "result": "Mismatch",
                "severity": "warning",
                "detail": detail,
            })
            mismatch_reasons.append(detail)
            suggestions.append(
                f"Confirm material spelling or select from recommended materials: {', '.join(rec_materials)}."
            )
        else:
            checks.append({
                "check": "Material",
                "result": "Unlisted",
                "severity": "info",
                "detail": f"Custom material '{effective_material}' logged for manual review.",
            })

    # 4. Water Volume Consistency Check
    if water_volume_liters is None or water_volume_liters <= 0:
        checks.append({
            "check": "Water volume",
            "result": "Invalid",
            "severity": "error",
            "detail": "Water volume being treated must be greater than 0 litres.",
        })
        blocking_errors.append("Water volume treated must be greater than zero litres.")
    elif rec_volume > 0 and abs(water_volume_liters - rec_volume) / rec_volume > 0.25:
        pct_diff = round(abs(water_volume_liters - rec_volume) / rec_volume * 100.0, 1)
        checks.append({
            "check": "Water volume",
            "result": "Discrepancy Warning",
            "severity": "warning",
            "detail": (
                f"Entered volume ({water_volume_liters:g} L) differs by {pct_diff}% from test recommendation "
                f"volume ({rec_volume:g} L)."
            ),
        })
        warnings.append(
            f"Water volume ({water_volume_liters:g} L) differs from the original test's treatment volume ({rec_volume:g} L)."
        )
        suggestions.append(f"Confirm whether batch size changed from {rec_volume:g} L.")
    else:
        checks.append({
            "check": "Water volume",
            "result": "Match",
            "severity": "ok",
            "detail": f"Batch water volume ({water_volume_liters:g} L) aligns with recommendation ({rec_volume:g} L).",
        })

    # 5. Unit & 6. Quantity / Dosage Validation
    dosage_validated = False
    unit_ok = True
    if norm_unit and norm_unit not in ALLOWED_MATERIAL_UNITS:
        unit_ok = False
        checks.append({
            "check": "Unit",
            "result": "Invalid unit",
            "severity": "error",
            "detail": f"'{norm_unit}' is not a supported unit ({', '.join(ALLOWED_MATERIAL_UNITS)}).",
        })
        blocking_errors.append(f"Invalid material unit '{norm_unit}'. Allowed: {', '.join(ALLOWED_MATERIAL_UNITS)}.")
    elif catalog_entry and norm_unit and norm_unit not in catalog_entry["allowed_units"]:
        unit_ok = False
        checks.append({
            "check": "Unit",
            "result": "Wrong unit",
            "severity": "warning",
            "detail": (
                f"Unit '{norm_unit}' is unusual for {catalog_entry['canonical_name']}; "
                f"expected {', '.join(catalog_entry['allowed_units'])}."
            ),
        })
        warnings.append(
            f"Check unit '{norm_unit}' for {catalog_entry['canonical_name']} (expected: {', '.join(catalog_entry['allowed_units'])})."
        )
        suggestions.append(f"Use unit '{catalog_entry['allowed_units'][0]}' for {catalog_entry['canonical_name']}.")
    else:
        checks.append({
            "check": "Unit",
            "result": "Match" if norm_unit else "Not specified",
            "severity": "ok" if norm_unit else "info",
            "detail": f"Unit '{norm_unit}' accepted." if norm_unit else "No material unit entered yet.",
        })

    # Dosage / Material Quantity check
    if material_quantity is not None and material_quantity <= 0:
        checks.append({
            "check": "Dosage",
            "result": "Invalid quantity",
            "severity": "error",
            "detail": "Material quantity cannot be zero or negative.",
        })
        blocking_errors.append("Material quantity must be positive when provided.")
    elif norm_method == "Chlorination" or (
        catalog_entry and catalog_entry["id"] in ("sodium_hypochlorite", "chlorine_tablets")
    ):
        checks.append({
            "check": "Dosage",
            "result": "Not validated",
            "severity": "warning",
            "detail": (
                "Chlorination dosage cannot be calculated or validated using only pH, turbidity, and TDS. "
                "Requires chlorine demand, contact time, and residual chlorine measurement."
            ),
        })
        warnings.append(
            "Chlorination safety notice: dosage is NOT validated from pH, turbidity, and TDS alone."
        )
    elif catalog_entry and material_quantity is not None:
        scale_factor = max(0.05, (water_volume_liters or rec_volume or 20.0) / 1000.0)
        max_plausible = catalog_entry["max_qty_per_1000l"] * max(1.0, scale_factor)
        if material_quantity > max_plausible:
            checks.append({
                "check": "Dosage",
                "result": "Implausible quantity",
                "severity": "warning",
                "detail": (
                    f"Entered quantity ({material_quantity:g} {norm_unit or 'units'}) is unexpectedly high "
                    f"for {water_volume_liters:g} L of water (check decimal placement or units)."
                ),
            })
            warnings.append(
                f"Material quantity {material_quantity:g} {norm_unit} appears implausibly large for {water_volume_liters:g} L."
            )
            suggestions.append("Verify decimal placement and material units before saving.")
        elif catalog_entry["dosage_validated"] and unit_ok:
            dosage_validated = True
            checks.append({
                "check": "Dosage",
                "result": "Validated",
                "severity": "ok",
                "detail": catalog_entry["dosage_note"],
            })
        else:
            checks.append({
                "check": "Dosage",
                "result": "Not validated",
                "severity": "warning",
                "detail": catalog_entry["dosage_note"],
            })
            warnings.append("Dosage is marked Not validated; follow manufacturer instructions and retest.")
    elif material_quantity is None and effective_material:
        checks.append({
            "check": "Dosage",
            "result": "Not specified",
            "severity": "warning",
            "detail": "Material quantity not recorded; dosage cannot be validated.",
        })
        warnings.append("Material quantity is missing; record actual quantity used if applicable.")
    else:
        checks.append({
            "check": "Dosage",
            "result": "Not validated",
            "severity": "info",
            "detail": "No validated chemical dosage formula applies to these readings.",
        })

    # 7. Treatment Date & Required Fields Completeness
    date_issue = False
    if treatment_date is not None:
        trt_dt = treatment_date if treatment_date.tzinfo else treatment_date.replace(tzinfo=timezone.utc)
        test_dt = test.tested_at if test.tested_at.tzinfo else test.tested_at.replace(tzinfo=timezone.utc)
        if trt_dt < test_dt:
            date_issue = True
            warnings.append(
                f"Treatment date ({trt_dt.strftime('%Y-%m-%d %H:%M')}) precedes the linked water test "
                f"date ({test_dt.strftime('%Y-%m-%d %H:%M')})."
            )
            suggestions.append("Verify treatment timestamp or select the earlier water test.")

    missing_completed_details: list[str] = []
    if status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING"):
        if not performed_by.strip():
            missing_completed_details.append("Performed By")
        if not effective_material and norm_method != "Routine Monitoring Only":
            missing_completed_details.append("Materials / Equipment Used")

    if missing_completed_details or date_issue:
        checks.append({
            "check": "Required fields",
            "result": "Incomplete / Check date",
            "severity": "warning",
            "detail": (
                f"Check: {', '.join(missing_completed_details) if missing_completed_details else 'treatment timestamp'}."
            ),
        })
        if missing_completed_details:
            warnings.append(
                f"Completed treatment record is missing: {', '.join(missing_completed_details)}."
            )
    else:
        checks.append({
            "check": "Required fields",
            "result": "Complete",
            "severity": "ok",
            "detail": "Required treatment details and timeline are consistent.",
        })

    # 8. Supporting Evidence Check (informational / recommended)
    checks.append({
        "check": "Supporting evidence",
        "result": "Attached" if has_supporting_document else "Not attached",
        "severity": "ok" if has_supporting_document else "info",
        "detail": (
            "Supporting document or photo provided."
            if has_supporting_document
            else "Optional photo/invoice recommended for audit traceability."
        ),
    })

    # Determine Overall Verification Status & Score
    all_warnings = mismatch_reasons + warnings
    has_mismatch = len(mismatch_reasons) > 0

    if blocking_errors:
        verification_status = "REQUIRES_REVIEW"
    elif has_mismatch:
        verification_status = "TREATMENT_MISMATCH"
    elif missing_completed_details:
        verification_status = "INCOMPLETE_RECORD"
    elif not dosage_validated and (norm_method == "Chlorination" or material_quantity is not None):
        verification_status = "DOSAGE_NOT_VALIDATED"
    elif all_warnings:
        verification_status = "MATCH_WITH_WARNINGS"
    else:
        verification_status = "VERIFIED_MATCH"

    # Compute transparent checklist score (0..100)
    ok_checks = sum(1 for c in checks if c["severity"] == "ok")
    verification_score = int(round((ok_checks / max(1, len(checks))) * 100))

    if status == "COMPLETED_VERIFIED" and (has_mismatch or blocking_errors or missing_completed_details or not dosage_validated):
        blocking_errors.append(
            "Cannot assign status 'COMPLETED_VERIFIED' while mismatches, incomplete details, or unvalidated dosage exist."
        )

    mismatch_count = sum(1 for c in checks if c["result"] == "Mismatch")
    unvalidated_count = 1 if (not dosage_validated and any(c["check"] == "Dosage" and c["result"] == "Not validated" for c in checks)) else 0

    if verification_status == "VERIFIED_MATCH":
        summary = "Treatment method, target parameter, material, and water volume align with the system recommendation."
    else:
        summary = (
            f"Treatment record has {mismatch_count} mismatch(es) and {len(all_warnings)} warning(s)"
            + (f" ({unvalidated_count} unvalidated dosage)." if unvalidated_count else ".")
        )

    mismatch_banner = None
    if has_mismatch:
        mismatch_banner = (
            "WARNING – TREATMENT MISMATCH: The entered treatment method, target, or material does not match "
            f"the treatment recommendation for water test {test.test_code}."
        )

    return VerificationResult(
        verification_status=verification_status,
        verification_score=verification_score,
        summary=summary,
        mismatch_banner=mismatch_banner,
        checks=checks,
        warnings=all_warnings,
        blocking_errors=blocking_errors,
        suggestions=list(dict.fromkeys(suggestions)),
        requires_acknowledgement=bool(has_mismatch or (len(all_warnings) > 0 and status in ("COMPLETED", "COMPLETED_WARNING"))),
        normalized_material_name=catalog_entry["canonical_name"] if catalog_entry else effective_material,
        dosage_validated=dosage_validated,
    )
