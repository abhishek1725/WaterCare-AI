"""Security utilities: password hashing, JWT verification (local & Supabase), API keys, rate limiting."""

import hashlib
import hmac
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from jwt import PyJWKClient

from app.core.config import get_settings

_jwks_client_cache: dict[str, PyJWKClient] = {}


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_hex(16)
    iterations = 210_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${digest.hex()}"


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    """Verify a password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not stored_hash or not stored_hash.startswith("pbkdf2_sha256$"):
        return False
    try:
        _, iter_str, salt, hex_digest = stored_hash.split("$", 3)
        iterations = int(iter_str)
        computed = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations
        ).hex()
        return hmac.compare_digest(computed, hex_digest)
    except (ValueError, TypeError):
        return False


def create_access_token(
    user_id: str,
    email: str,
    role: str,
    expires_minutes: Optional[int] = None,
    *,
    token_version: int = 1,
    platform_role: str = "user",
    org_id: Optional[str] = None,
) -> str:
    settings = get_settings()
    expire_delta = timedelta(minutes=expires_minutes or settings.jwt_access_token_expire_minutes)
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "platform_role": platform_role,
        "tv": token_version,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + expire_delta).timestamp()),
    }
    if org_id is not None:
        payload["org_id"] = str(org_id)
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_local_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])


def _get_jwks_client(supabase_url: str) -> PyJWKClient:
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    if jwks_url not in _jwks_client_cache:
        _jwks_client_cache[jwks_url] = PyJWKClient(jwks_url, cache_keys=True, lifespan=300)
    return _jwks_client_cache[jwks_url]


def decode_supabase_token(token: str) -> dict[str, Any]:
    """Verify a Supabase Auth JWT signature, issuer, audience, and expiration using JWKS or HS256 secret."""
    settings = get_settings()
    if not settings.supabase_url:
        raise jwt.InvalidTokenError("Supabase URL is not configured for JWT verification.")

    expected_issuer = f"{settings.supabase_url.rstrip('/')}/auth/v1"
    header = jwt.get_unverified_header(token)
    alg = str(header.get("alg") or "")

    decode_kwargs: dict[str, Any] = {
        "audience": "authenticated",
        "issuer": expected_issuer,
        "options": {"require": ["exp", "sub"]},
    }

    if alg in ("HS256", "HS384", "HS512"):
        if not settings.supabase_jwt_secret:
            raise jwt.InvalidTokenError("SUPABASE_JWT_SECRET is required to verify symmetric Supabase tokens.")
        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=[alg],
            **decode_kwargs,
        )

    if alg in ("RS256", "RS384", "RS512", "ES256", "ES384", "ES512"):
        jwks_client = _get_jwks_client(settings.supabase_url)
        signing_key = jwks_client.get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=[alg],
            **decode_kwargs,
        )

    raise jwt.InvalidTokenError(f"Unsupported JWT signing algorithm: {alg or 'none'}")


def decode_any_token(token: str) -> dict[str, Any]:
    """Decode JWT using configured auth provider without masking expired or invalid Supabase tokens."""
    settings = get_settings()
    if settings.is_supabase_auth:
        header = jwt.get_unverified_header(token)
        unverified = jwt.decode(token, options={"verify_signature": False})
        iss = str(unverified.get("iss") or "")
        aud = unverified.get("aud")
        is_supabase_issued = (
            iss.endswith("/auth/v1")
            or aud == "authenticated"
            or (isinstance(aud, list) and "authenticated" in aud)
            or bool(header.get("kid"))
        )
        if is_supabase_issued:
            return decode_supabase_token(token)
        return decode_local_token(token)
    return decode_local_token(token)


def generate_device_api_key() -> tuple[str, str, str]:
    """Generate (raw_api_key, prefix, sha256_hash) for an IoT device."""
    raw = f"wc_dev_{secrets.token_urlsafe(24)}"
    prefix = raw[:14]
    return raw, prefix, hash_api_key(raw)


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def hash_ip(ip_address: Optional[str]) -> Optional[str]:
    if not ip_address:
        return None
    return hashlib.sha256(ip_address.encode("utf-8")).hexdigest()[:32]


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window_seconds: int = 60) -> bool:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(now)
            return True


rate_limiter = SlidingWindowRateLimiter()
