from datetime import UTC, datetime

from pydantic import AwareDatetime, BaseModel, Field, field_validator

from app.schemas.base import ReadModel


class BookingCreate(BaseModel):
    user_id: int
    machine_id: int
    start_at: AwareDatetime = Field(description="Начало слота с часовым поясом")


class BookingUpdate(BaseModel):
    start_at: AwareDatetime


class ScheduleRead(ReadModel):
    machine_id: int
    start_at: datetime
    end_at: datetime

    @field_validator("start_at", "end_at")
    @classmethod
    def ensure_timezone(cls, value: datetime) -> datetime:
        return value.replace(tzinfo=value.tzinfo or UTC)


class BookingRead(ScheduleRead):
    id: int
    user_id: int
    created_at: datetime
