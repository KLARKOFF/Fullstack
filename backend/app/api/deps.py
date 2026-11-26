from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access, unauthorized
from app.db.database import get_db
from app.models import RefreshSession, User, UserRole
from app.services.auth import active

bearer = HTTPBearer(auto_error=False)
DbSession = Annotated[Session, Depends(get_db)]


def current_user(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> User:
    if credentials is None:
        raise unauthorized()
    user_id, session_id = decode_access(credentials.credentials)
    session = db.get(RefreshSession, session_id)
    user = db.get(User, user_id)
    if user is None or not active(session) or session.user_id != user_id:
        raise unauthorized()
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require_admin(user: CurrentUser) -> User:
    if user.role != UserRole.admin:
        raise HTTPException(403, "Требуются права администратора")
    return user


AdminUser = Annotated[User, Depends(require_admin)]


def check_owner(user: User, owner_id: int) -> None:
    if user.id != owner_id and user.role != UserRole.admin:
        raise HTTPException(403, "Нет доступа к чужим данным")
