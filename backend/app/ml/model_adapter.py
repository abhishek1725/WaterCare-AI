"""Modular Machine Learning Integration Adapter for WaterCare AI.

IMPORTANT:
- Never trains a dummy model and never fabricates predictions.
- Sample quantity, treatment quantity, property IDs, and user data MUST NEVER be
  passed to the ML model.
- Required feature order: ["pH", "Turbidity_NTU", "TDS_ppm"].
- Until independent clinical/regulatory/field validation is completed, any loaded
  artifact is explicitly marked as a development model (`DEVELOPMENT_UNVALIDATED`).
"""

from __future__ import annotations

import json
import logging
import math
import pickle
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

import joblib

from app.core.config import BACKEND_ROOT, PROJECT_ROOT, get_settings

logger = logging.getLogger("watercare.ml")

EXPECTED_FEATURE_ORDER: tuple[str, str, str] = ("pH", "Turbidity_NTU", "TDS_ppm")


@dataclass(frozen=True)
class MLModelStatus:
    available: bool
    ml_status: str  # "AVAILABLE" | "NOT_AVAILABLE" | "ERROR"
    display_message: str
    model_name: str
    model_version: str
    validation_status: str
    expected_features: list[str]
    model_path: Optional[str] = None
    metadata_path: Optional[str] = None
    error_detail: Optional[str] = None


@dataclass(frozen=True)
class MLPredictionOutput:
    ml_status: str  # "AVAILABLE" | "NOT_AVAILABLE" | "ERROR"
    display_message: str
    validation_status: str
    model_name: Optional[str]
    model_version: Optional[str]
    feature_order: list[str]
    predicted_label: Optional[str] = None
    probability_score: Optional[float] = None
    raw_output: Optional[dict[str, Any]] = None


class WaterQualityModelAdapter:
    """Singleton-style lazy loader and validator for the Random Forest artifact."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded = False
        self._model: Any = None
        self._resolved_path: Optional[Path] = None
        self._metadata_path: Optional[Path] = None
        self._metadata: dict[str, Any] = {}
        self._load_error: Optional[str] = None

    def _discover_model_path(self) -> Optional[Path]:
        settings = get_settings()
        if settings.ml_model_path.strip():
            configured = Path(settings.ml_model_path.strip())
            if not configured.is_absolute():
                candidate_backend = (BACKEND_ROOT / configured).resolve()
                candidate_project = (PROJECT_ROOT / configured).resolve()
                if candidate_backend.exists():
                    return candidate_backend
                if candidate_project.exists():
                    return candidate_project
                return candidate_backend
            return configured

        model_dir = PROJECT_ROOT / "model"
        if model_dir.exists():
            preferred = model_dir / "water_quality_model.pkl"
            if preferred.exists():
                return preferred
            for ext in ("*.joblib", "*.pkl"):
                matches = sorted(model_dir.glob(ext))
                if matches:
                    return matches[0]
        return None

    @staticmethod
    def _discover_metadata_path(model_path: Path) -> Optional[Path]:
        candidates = [
            model_path.parent / "water_quality_model_metadata.json",
            model_path.with_name(f"{model_path.stem}_metadata.json"),
        ]
        for candidate in candidates:
            if candidate.exists() and candidate.is_file():
                return candidate
        return None

    @staticmethod
    def _load_artifact_file(path: Path) -> Any:
        try:
            return joblib.load(path)
        except Exception as joblib_exc:
            try:
                with path.open("rb") as f:
                    return pickle.load(f)
            except Exception:
                raise joblib_exc

    @staticmethod
    def _validate_loaded_contract(model_obj: Any, metadata: dict[str, Any]) -> None:
        if not hasattr(model_obj, "predict"):
            raise TypeError("Loaded artifact does not implement a .predict() method.")

        n_features = getattr(model_obj, "n_features_in_", None)
        if n_features is not None and int(n_features) != len(EXPECTED_FEATURE_ORDER):
            raise ValueError(
                f"Model expects {n_features} features, but WaterCare contract requires "
                f"{len(EXPECTED_FEATURE_ORDER)} ({list(EXPECTED_FEATURE_ORDER)})."
            )

        feature_names_in = getattr(model_obj, "feature_names_in_", None)
        if feature_names_in is not None:
            actual_names = [str(f) for f in list(feature_names_in)]
            if actual_names != list(EXPECTED_FEATURE_ORDER):
                raise ValueError(
                    f"Model feature_names_in_ {actual_names} does not match required order "
                    f"{list(EXPECTED_FEATURE_ORDER)}."
                )

        meta_features = metadata.get("features") or metadata.get("feature_names")
        if isinstance(meta_features, list) and [str(x) for x in meta_features] != list(
            EXPECTED_FEATURE_ORDER
        ):
            raise ValueError(
                f"Metadata features {meta_features} do not match required order "
                f"{list(EXPECTED_FEATURE_ORDER)}."
            )

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            path = self._discover_model_path()
            self._resolved_path = path
            self._metadata_path = None
            self._metadata = {}
            if path is None or not path.exists() or not path.is_file():
                self._model = None
                self._load_error = None
                self._loaded = True
                logger.info("ML model artifact not present; running with rule-based assessment only.")
                return
            try:
                meta_path = self._discover_metadata_path(path)
                self._metadata_path = meta_path
                metadata: dict[str, Any] = {}
                if meta_path is not None:
                    metadata = json.loads(meta_path.read_text(encoding="utf-8"))
                    if not isinstance(metadata, dict):
                        raise ValueError("Metadata JSON root must be an object.")
                self._metadata = metadata

                loaded_obj = self._load_artifact_file(path)
                self._validate_loaded_contract(loaded_obj, metadata)
                self._model = loaded_obj
                self._load_error = None
                logger.info("Loaded ML model artifact once from %s", path)
            except Exception as exc:  # noqa: BLE001
                self._model = None
                self._load_error = str(exc)
                logger.exception("Failed to load ML model artifact from %s", path)
            finally:
                self._loaded = True

    def reset_cache(self) -> None:
        """Reset cached artifact state (useful for unit tests or reloading)."""
        with self._lock:
            self._loaded = False
            self._model = None
            self._resolved_path = None
            self._metadata_path = None
            self._metadata = {}
            self._load_error = None

    def get_status(self) -> MLModelStatus:
        self._ensure_loaded()
        settings = get_settings()
        model_name = str(
            self._metadata.get("model_name")
            or self._metadata.get("model_type")
            or settings.ml_model_name
        )
        model_version = str(
            self._metadata.get("model_version")
            or self._metadata.get("training_date")
            or settings.ml_model_version
        )

        if self._load_error:
            return MLModelStatus(
                available=False,
                ml_status="ERROR",
                display_message="ML model artifact failed validation; rule-based screening active.",
                model_name=model_name,
                model_version=model_version,
                validation_status="INVALID_ARTIFACT",
                expected_features=list(EXPECTED_FEATURE_ORDER),
                model_path=str(self._resolved_path) if self._resolved_path else None,
                metadata_path=str(self._metadata_path) if self._metadata_path else None,
                error_detail=self._load_error,
            )
        if self._model is None:
            return MLModelStatus(
                available=False,
                ml_status="NOT_AVAILABLE",
                display_message="ML model integration pending",
                model_name=model_name,
                model_version="pending",
                validation_status="PENDING_ARTIFACT",
                expected_features=list(EXPECTED_FEATURE_ORDER),
                model_path=None,
                metadata_path=None,
            )
        return MLModelStatus(
            available=True,
            ml_status="AVAILABLE",
            display_message="Random Forest development model active (not independently validated)",
            model_name=model_name,
            model_version=model_version,
            validation_status="DEVELOPMENT_UNVALIDATED",
            expected_features=list(EXPECTED_FEATURE_ORDER),
            model_path=str(self._resolved_path) if self._resolved_path else None,
            metadata_path=str(self._metadata_path) if self._metadata_path else None,
        )

    @staticmethod
    def validate_features(ph: float, turbidity_ntu: float, tds_ppm: float) -> list[float]:
        """Validate and return the 3 features in exact training order [pH, Turbidity_NTU, TDS_ppm]."""
        values = (ph, turbidity_ntu, tds_ppm)
        names = EXPECTED_FEATURE_ORDER
        for name, val in zip(names, values):
            if not isinstance(val, (int, float)) or isinstance(val, bool) or not math.isfinite(val):
                raise ValueError(f"Feature '{name}' must be a finite numeric value.")
        if not (0.0 <= ph <= 14.0):
            raise ValueError("Feature 'pH' must be within [0.0, 14.0].")
        if turbidity_ntu < 0.0:
            raise ValueError("Feature 'Turbidity_NTU' cannot be negative.")
        if tds_ppm < 0.0:
            raise ValueError("Feature 'TDS_ppm' cannot be negative.")
        return [float(ph), float(turbidity_ntu), float(tds_ppm)]

    def predict(self, *, ph: float, turbidity_ntu: float, tds_ppm: float) -> MLPredictionOutput:
        """Run inference ONLY when a verified model artifact is loaded.

        Sample quantity, treatment quantity, property IDs, and user information are
        excluded from the method signature so they can never enter model inputs.
        """
        ordered_features = self.validate_features(ph=ph, turbidity_ntu=turbidity_ntu, tds_ppm=tds_ppm)
        status = self.get_status()
        if not status.available or self._model is None:
            return MLPredictionOutput(
                ml_status=status.ml_status,
                display_message=status.display_message,
                validation_status=status.validation_status,
                model_name=status.model_name if status.ml_status == "ERROR" else None,
                model_version=status.model_version if status.ml_status == "ERROR" else None,
                feature_order=list(EXPECTED_FEATURE_ORDER),
                predicted_label=None,
                probability_score=None,
                raw_output=None,
            )

        feature_matrix: Any = [ordered_features]
        if getattr(self._model, "feature_names_in_", None) is not None:
            try:
                import pandas as pd

                feature_matrix = pd.DataFrame([ordered_features], columns=list(EXPECTED_FEATURE_ORDER))
            except ImportError:
                feature_matrix = [ordered_features]

        raw_pred = self._model.predict(feature_matrix)
        predicted_label = self._map_class_label(raw_pred[0]) if len(raw_pred) > 0 else None

        probability_score: Optional[float] = None
        class_probabilities: Optional[dict[str, float]] = None
        if hasattr(self._model, "predict_proba"):
            proba = self._model.predict_proba(feature_matrix)
            if len(proba) > 0:
                probs = [float(p) for p in proba[0]]
                probability_score = round(max(probs), 4)
                classes = getattr(self._model, "classes_", list(range(len(probs))))
                class_probabilities = {
                    self._map_class_label(c): round(p, 4) for c, p in zip(classes, probs)
                }

        return MLPredictionOutput(
            ml_status="AVAILABLE",
            display_message=status.display_message,
            validation_status=status.validation_status,
            model_name=status.model_name,
            model_version=status.model_version,
            feature_order=list(EXPECTED_FEATURE_ORDER),
            predicted_label=predicted_label,
            probability_score=probability_score,
            raw_output={
                "class_probabilities": class_probabilities,
                "validation_status": status.validation_status,
            }
            if class_probabilities
            else {"validation_status": status.validation_status},
        )

    def _map_class_label(self, raw_class: Any) -> str:
        mapping = self._metadata.get("class_mapping") or self._metadata.get("label_mapping")
        if isinstance(mapping, dict) and str(raw_class) in mapping:
            return str(mapping[str(raw_class)])

        # Standard binary Safe/Unsafe encoding when metadata confirms Label / *_safe metrics
        metrics = self._metadata.get("metrics") or {}
        classes = [str(c) for c in getattr(self._model, "classes_", [])]
        if classes == ["0", "1"] and (
            self._metadata.get("target") == "Label"
            or any(k.endswith("_safe") for k in metrics)
        ):
            if str(raw_class) == "0":
                return "Unsafe"
            if str(raw_class) == "1":
                return "Safe"
        return str(raw_class)


model_adapter = WaterQualityModelAdapter()
