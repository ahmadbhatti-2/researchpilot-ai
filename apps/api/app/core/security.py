"""Password hashing and signed tokens.

One place for the crypto so no endpoint ever touches a hash or a claim directly. Passwords use
argon2id (never raw SHA), and every token carries a `kind` claim so an access token can never be
replayed as a refresh token — or as a short-lived SSE stream token.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

ALGORITHM = "HS256"
_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def _token(subject: UUID, kind: str, lifetime: timedelta, secret: str) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {"sub": str(subject), "kind": kind, "iat": now, "exp": now + lifetime},
        secret,
        algorithm=ALGORITHM,
    )


def create_access_token(user_id: UUID, secret: str, minutes: int) -> str:
    return _token(user_id, "access", timedelta(minutes=minutes), secret)


def create_refresh_token(user_id: UUID, secret: str, days: int) -> str:
    return _token(user_id, "refresh", timedelta(days=days), secret)


def create_stream_token(user_id: UUID, secret: str) -> str:
    """Seconds, not minutes: it only has to survive the EventSource handshake."""
    return _token(user_id, "stream", timedelta(seconds=60), secret)


def decode_token(token: str, secret: str, kind: str) -> UUID:
    """Return the subject, or raise `ValueError` for anything expired, forged or mis-typed."""
    try:
        claims = jwt.decode(token, secret, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise ValueError("invalid token") from exc
    if claims.get("kind") != kind or not claims.get("sub"):
        raise ValueError("invalid token")
    try:
        return UUID(claims["sub"])
    except ValueError as exc:
        raise ValueError("invalid token") from exc
