"""CLI helper to create clearly-labelled demonstration accounts and sample property data.

Set `WATERCARE_DEMO_PASSWORD` in your environment before running if you want to sign in
to the generated demo accounts; otherwise random locked credentials are generated.
"""

import os

from app.core.config import get_settings
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.services.demo_seeder import seed_demo_workspace


def main() -> None:
    settings = get_settings()
    if settings.database_url.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        created = seed_demo_workspace(db)
        pwd_source = "WATERCARE_DEMO_PASSWORD env var" if os.environ.get("WATERCARE_DEMO_PASSWORD") else "generated random locked credentials"
        print("Demo seed complete:", created, f"(password source: {pwd_source})")
        print("Accounts:")
        print("  Admin : admin@watercare.demo")
        print("  Owner : owner@watercare.demo")
        print("  Tenant: tenant@watercare.demo")
    finally:
        db.close()


if __name__ == "__main__":
    main()
