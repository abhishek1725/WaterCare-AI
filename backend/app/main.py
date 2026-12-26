"""WaterCare AI FastAPI Application Entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    admin,
    auth,
    dashboard,
    houses,
    iot,
    notifications,
    org_resources,
    organizations,
    reports,
    super_admin,
    treatments,
    water_tests,
)
from app.core.config import get_settings
from app.core.logging_config import setup_logging
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.ml.model_adapter import model_adapter
from app.models import entities  # noqa: F401
from app.services.demo_seeder import seed_demo_workspace
from app.services.platform_seed_service import ensure_platform_catalog, migrate_legacy_records_to_orgs

settings = get_settings()
setup_logging(settings.debug)


@asynccontextmanager
async def lifespan(app: FastAPI):  # noqa: ARG001
    # Ensure schema tables exist in local SQLite dev mode; Supabase Postgres uses schema.sql / Alembic
    if settings.database_url.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_platform_catalog(db)
        if settings.seed_demo_on_empty:
            seed_demo_workspace(db)
        migrate_legacy_records_to_orgs(db)
    finally:
        db.close()
    # Warm up ML adapter status check once (non-blocking if absent)
    model_adapter.get_status()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "WaterCare AI Backend API — Smart Water Quality Monitoring, BIS IS 10500:2012 "
        "Rule-Based Screening, Modular ML Adapter, PDF Screening Reports, QR Verification, "
        "and Future ESP32 IoT Ingestion."
    ),
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(houses.router)
app.include_router(water_tests.router)
app.include_router(reports.router)
app.include_router(dashboard.router)
app.include_router(iot.router)
app.include_router(notifications.router)
app.include_router(admin.router)
app.include_router(super_admin.router)
app.include_router(organizations.router)
app.include_router(org_resources.router)
app.include_router(treatments.router)


@app.get("/health", tags=["Health"])
def health_check():
    ml_status = model_adapter.get_status()
    return {
        "status": "ok",
        "service": settings.app_name,
        "auth_provider": "supabase" if settings.is_supabase_auth else "local",
        "ml_status": ml_status.ml_status,
    }
