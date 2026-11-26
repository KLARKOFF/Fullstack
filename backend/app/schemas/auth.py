from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.users import UserName


class Register(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: UserName
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class Refresh(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=256)


class Tokens(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
