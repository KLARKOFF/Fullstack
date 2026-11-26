from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import ConflictError
from app.core.security import (
    access_token,
    digest,
    hash_password,
    new_refresh,
    unauthorized,
    verify_password,
)
from app.models import RefreshSession, User, UserRole
from app.schemas.auth import Login, Register, Tokens


def active(session: RefreshSession | None) -> bool:
    if session is None or session.revoked_at is not None:
        return False
    expires = session.expires_at.replace(tzinfo=session.expires_at.tzinfo or UTC)
    return expires > datetime.now(UTC)


def issue(db: Session, user: User) -> Tokens:
    refresh = new_refresh()
    session = RefreshSession(
        user_id=user.id,
        token_hash=digest(refresh),
        expires_at=datetime.now(UTC)
        + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(session)
    db.flush()
    tokens = Tokens(
        access_token=access_token(user.id, session.id), refresh_token=refresh
    )
    db.commit()
    return tokens


def register(db: Session, data: Register) -> Tokens:
    user = User(
        name=data.name,
        email=data.email.lower(),
        role=UserRole.user,
        password_hash=hash_password(data.password),
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ConflictError("Пользователь с таким email уже существует") from None
    return issue(db, user)


def login(db: Session, data: Login) -> Tokens:
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Неверный email или пароль")
    return issue(db, user)


def refresh(db: Session, token: str) -> Tokens:
    session = db.scalar(
        select(RefreshSession)
        .where(RefreshSession.token_hash == digest(token))
        .with_for_update()
    )
    if not active(session) or db.get(User, session.user_id) is None:
        raise unauthorized()
    # Срок сессии не продлеваем; старый refresh недействителен.
    token = new_refresh()
    session.token_hash = digest(token)
    db.commit()
    return Tokens(
        access_token=access_token(session.user_id, session.id), refresh_token=token
    )


def logout(db: Session, token: str) -> None:
    session = db.scalar(
        select(RefreshSession)
        .where(RefreshSession.token_hash == digest(token))
        .with_for_update()
    )
    if session is not None:
        session.revoked_at = datetime.now(UTC)
        db.commit()
