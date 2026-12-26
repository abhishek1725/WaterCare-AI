"""Secure CLI bootstrap utility for provisioning or updating a WaterCare AI Admin account.

Never hardcodes passwords or commits credentials. Passwords are read securely
from an interactive hidden terminal prompt (`getpass`) or `WATERCARE_ADMIN_PASSWORD`,
or initialized in a locked state (`--init-locked`) until set by the operator.
"""

from __future__ import annotations

import argparse
import getpass
import os
import secrets
import sys

from app.core.config import get_settings
from app.core.security import hash_password
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.models.entities import Profile
from app.services.audit_service import record_audit_log


def _prompt_strong_password() -> str:
    env_pwd = os.environ.get("WATERCARE_ADMIN_PASSWORD")
    if env_pwd:
        if len(env_pwd) < 12:
            raise ValueError("WATERCARE_ADMIN_PASSWORD must be at least 12 characters long.")
        return env_pwd

    pwd = getpass.getpass("Enter new Admin password (min. 12 characters): ")
    if len(pwd) < 12:
        raise ValueError("Admin password must be at least 12 characters long.")
    confirm = getpass.getpass("Confirm Admin password: ")
    if pwd != confirm:
        raise ValueError("Passwords do not match.")
    return pwd


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or update a WaterCare AI Admin account.")
    parser.add_argument("--email", required=True, help="Admin login email address")
    parser.add_argument("--name", default="WaterCare Administrator", help="Admin display name")
    parser.add_argument(
        "--init-locked",
        action="store_true",
        help="Create/promote account with a random discarded password lock until operator sets one.",
    )
    args = parser.parse_args()

    settings = get_settings()
    if settings.is_supabase_auth:
        print(
            "Supabase Auth mode is active. Create the user in Supabase Auth first, "
            "then promote their role to 'admin' in public.profiles via Supabase SQL Editor.",
            file=sys.stderr,
        )
        return 1

    if settings.database_url.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)

    normalized_email = args.email.strip().lower()
    try:
        from email_validator import EmailNotValidError, validate_email

        normalized_email = validate_email(normalized_email, check_deliverability=False).normalized
    except EmailNotValidError as exc:
        print(f"Invalid email address ({exc}). Avoid reserved domains like .local.", file=sys.stderr)
        return 1

    if args.init_locked:
        # Cryptographically random discarded credential; cannot be guessed or logged
        raw_password = secrets.token_urlsafe(32)
        mode_note = "locked_pending_operator_password"
    else:
        try:
            raw_password = _prompt_strong_password()
        except ValueError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1
        mode_note = "operator_password_configured"

    db = SessionLocal()
    try:
        user = db.query(Profile).filter(Profile.email == normalized_email).first()
        if user:
            user.full_name = args.name.strip() or user.full_name
            user.role = "admin"
            user.platform_role = "super_admin"
            user.is_active = True
            user.password_hash = hash_password(raw_password)
            action = "SUPER_ADMIN_ACCOUNT_UPDATED"
        else:
            user = Profile(
                email=normalized_email,
                full_name=args.name.strip(),
                role="admin",
                platform_role="super_admin",
                is_active=True,
                password_hash=hash_password(raw_password),
            )
            db.add(user)
            db.flush()
            action = "SUPER_ADMIN_ACCOUNT_CREATED"

        record_audit_log(
            db,
            actor_user_id=user.id,
            actor_role="super_admin",
            action=action,
            entity_type="profile",
            entity_id=str(user.id),
            details={"email": user.email, "platform_role": "super_admin", "setup_mode": mode_note},
        )
        db.commit()
        db.refresh(user)
        print(
            f"Platform Super Admin ready: email={user.email} | platform_role={user.platform_role} | "
            f"role={user.role} | is_active={user.is_active} | mode={mode_note}"
        )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
