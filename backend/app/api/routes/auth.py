from fastapi import APIRouter, Response

from app.api.deps import CurrentUser, DbSession
from app.schemas.auth import Login, Refresh, Register, Tokens
from app.schemas.users import UserRead
from app.services import auth

router = APIRouter(prefix="/auth", tags=["Аутентификация"])


@router.post("/register", response_model=Tokens, status_code=201)
def register(data: Register, db: DbSession):
    return auth.register(db, data)


@router.post("/login", response_model=Tokens)
def login(data: Login, db: DbSession):
    return auth.login(db, data)


@router.post("/refresh", response_model=Tokens)
def refresh(data: Refresh, db: DbSession):
    return auth.refresh(db, data.refresh_token)


@router.post("/logout", status_code=204)
def logout(data: Refresh, db: DbSession):
    auth.logout(db, data.refresh_token)
    return Response(status_code=204)


@router.get("/me", response_model=UserRead)
def me(user: CurrentUser):
    return user
