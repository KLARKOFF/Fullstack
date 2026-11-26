from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, status
from pydantic import AwareDatetime

from app.api.deps import CurrentUser, DbSession, check_owner
from app.schemas import BookingCreate, BookingRead, BookingUpdate
from app.schemas.bookings import ScheduleRead
from app.services import bookings

router = APIRouter(prefix="/bookings", tags=["Брони"])


@router.get("", response_model=list[BookingRead])
def list_bookings(
    db: DbSession,
    user: CurrentUser,
    machine_id: int | None = None,
    user_id: int | None = None,
    date_from: AwareDatetime | None = None,
    date_to: AwareDatetime | None = None,
):
    """Брони, пересекающиеся с интервалом [date_from, date_to)."""
    if user.role != "admin":
        if user_id is not None:
            check_owner(user, user_id)
        user_id = user.id
    return bookings.list_bookings(db, machine_id, user_id, date_from, date_to)


@router.get("/schedule", response_model=list[ScheduleRead])
def schedule(db: DbSession):
    """Публичные занятые интервалы без ID пользователя и брони."""
    return bookings.list_bookings(db, date_from=datetime.now(UTC) - timedelta(days=1))


@router.post("", response_model=BookingRead, status_code=status.HTTP_201_CREATED)
def create_booking(data: BookingCreate, db: DbSession, user: CurrentUser):
    check_owner(user, data.user_id)
    return bookings.create_booking(db, data)


@router.get("/{booking_id}", response_model=BookingRead)
def get_booking(booking_id: int, db: DbSession, user: CurrentUser):
    check_owner(user, bookings.get_booking(db, booking_id).user_id)
    return bookings.get_booking(db, booking_id)


@router.patch("/{booking_id}", response_model=BookingRead)
def update_booking(
    booking_id: int, data: BookingUpdate, db: DbSession, user: CurrentUser
):
    check_owner(user, bookings.get_booking(db, booking_id).user_id)
    return bookings.update_booking(db, booking_id, data)


@router.delete("/{booking_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_booking(booking_id: int, db: DbSession, user: CurrentUser) -> None:
    check_owner(user, bookings.get_booking(db, booking_id).user_id)
    bookings.delete_booking(db, booking_id)
