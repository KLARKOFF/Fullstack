from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException

from app.core.config import settings

hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return hasher.hash(password)


def verify_password(password: str, encoded: str | None) -> bool:
    if not encoded:
        return False
    try:
        return hasher.verify(encoded, password)
    except (VerificationError, InvalidHashError):
        return False


def unauthorized():
    return HTTPException(
        401, "Недействительная сессия или токен", headers={"WWW-Authenticate": "Bearer"}
    )


def access_token(user_id: int, session_id: int) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(user_id),
            "sid": session_id,
            "type": "access",
            "iat": now,
            "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
        },
        settings.secret_key,
        algorithm="HS256",
    )


def decode_access(token: str) -> tuple[int, int]:
    try:
        data = jwt.decode(
            token,
            settings.secret_key,
            algorithms=["HS256"],
            options={"require": ["sub", "sid", "exp", "iat", "type"]},
        )
        if data["type"] != "access":
            raise ValueError()
        return int(data["sub"]), int(data["sid"])
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise unauthorized() from None


def new_refresh() -> str:
    return token_urlsafe(48)


def digest(token: str) -> str:
    return sha256(token.encode()).hexdigest()
