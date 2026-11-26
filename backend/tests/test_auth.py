"""API tests against an isolated SQLite database; PostgreSQL is not modified."""

# ruff: noqa: E402  # Настройки тестовой БД должны предшествовать импортам app.

import os
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

_tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + _tmp.name + "/test.db"
os.environ["SECRET_KEY"] = "test-only-secret-key-at-least-32-bytes"
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import digest
from app.db.database import Base, SessionLocal, engine
from app.main import app
from app.models import RefreshSession, User, UserRole


class AuthTests(unittest.TestCase):
    def setUp(self):
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
        self.client = TestClient(app)

    def register(self, email="one@example.com"):
        r = self.client.post(
            "/api/auth/register",
            json={"name": "Test", "email": email, "password": "secret123"},
        )
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()

    def headers(self, tokens):
        return {"Authorization": "Bearer " + tokens["access_token"]}

    def test_registration_login_and_permissions(self):
        tokens = self.register()
        h = self.headers(tokens)
        with SessionLocal() as db:
            user = db.scalar(select(User))
            self.assertTrue(user.password_hash.startswith("$argon2id$"))
            self.assertEqual(user.role, UserRole.user)
            self.assertEqual(
                db.scalar(select(RefreshSession)).token_hash,
                digest(tokens["refresh_token"]),
            )
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        me = self.client.get("/api/auth/me", headers=h).json()
        self.assertNotIn("password_hash", me)
        self.assertEqual(
            self.client.patch(
                f"/api/users/{me['id']}", headers=h, json={"name": "Changed"}
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/users/{me['id']}", headers=h, json={"role": "admin"}
            ).status_code,
            403,
        )
        other = self.register("other@example.com")
        other_id = self.client.get("/api/auth/me", headers=self.headers(other)).json()[
            "id"
        ]
        self.assertEqual(
            self.client.get(f"/api/users/{other_id}", headers=h).status_code, 403
        )
        self.assertEqual(
            self.client.get(
                "/api/bookings", headers=h, params={"user_id": other_id}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                "/api/bookings",
                headers=h,
                json={
                    "user_id": other_id,
                    "machine_id": 1,
                    "start_at": "2030-01-01T08:00:00Z",
                },
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/machines").status_code, 200)
        self.assertEqual(
            self.client.delete("/api/machines/1", headers=h).status_code, 403
        )
        for password, expected in [("wrong", 401), ("secret123", 200)]:
            self.assertEqual(
                self.client.post(
                    "/api/auth/login",
                    json={"email": "one@example.com", "password": password},
                ).status_code,
                expected,
            )
        self.assertEqual(
            self.client.post(
                "/api/auth/register",
                json={"name": "X", "email": "one@example.com", "password": "secret123"},
            ).status_code,
            409,
        )

    def test_refresh_and_logout(self):
        old = self.register()
        body = {"refresh_token": old["refresh_token"]}
        r = self.client.post("/api/auth/refresh", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        new = r.json()
        self.assertEqual(
            self.client.post("/api/auth/refresh", json=body).status_code, 401
        )
        self.assertEqual(
            self.client.post(
                "/api/auth/refresh", json={"refresh_token": "fake"}
            ).status_code,
            401,
        )
        body = {"refresh_token": new["refresh_token"]}
        self.assertEqual(
            self.client.post("/api/auth/logout", json=body).status_code, 204
        )
        self.assertEqual(
            self.client.post("/api/auth/refresh", json=body).status_code, 401
        )
        self.assertEqual(
            self.client.get("/api/auth/me", headers=self.headers(new)).status_code, 401
        )

    def test_atomic_registration(self):
        with patch("app.services.auth.access_token", side_effect=RuntimeError("test")):
            with self.assertRaises(RuntimeError):
                self.register()
        with SessionLocal() as db:
            self.assertIsNone(db.scalar(select(User)))
            self.assertIsNone(db.scalar(select(RefreshSession)))
        self.register()

    def test_expired_refresh(self):
        tokens = self.register()
        with SessionLocal() as db:
            db.scalar(select(RefreshSession)).expires_at = datetime.now(
                UTC
            ) - timedelta(seconds=1)
            db.commit()
        self.assertEqual(
            self.client.post(
                "/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
            ).status_code,
            401,
        )


class MVPTests(unittest.TestCase):
    def setUp(self):
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
        self.client = TestClient(app)
        from app.models import Laundry

        with SessionLocal() as db:
            laundry = Laundry(name="Test laundry")
            db.add(laundry)
            db.flush()
            self.laundry_id = laundry.id
            db.commit()
        self.owner, self.owner_id = self.account("owner@example.com")
        self.other, self.other_id = self.account("other@example.com")
        self.admin, admin_id = self.account("admin@example.com")
        with SessionLocal() as db:
            db.get(User, admin_id).role = UserRole.admin
            db.commit()
        self.machine = self.client.post(
            "/api/machines",
            headers=self.admin,
            json={
                "laundry_id": self.laundry_id,
                "number": 17,
                "type": "washer",
                "capacity": 6,
            },
        ).json()["id"]
        tomorrow = datetime.now(UTC) + timedelta(days=1)
        self.slot = tomorrow.replace(hour=8, minute=0, second=0, microsecond=0)

    def account(self, email):
        r = self.client.post(
            "/api/auth/register",
            json={"name": "Test", "email": email, "password": "secret123"},
        )
        self.assertEqual(r.status_code, 201, r.text)
        headers = {"Authorization": "Bearer " + r.json()["access_token"]}
        return headers, self.client.get("/api/auth/me", headers=headers).json()["id"]

    def create(self, headers, user_id, slot=None):
        return self.client.post(
            "/api/bookings",
            headers=headers,
            json={
                "user_id": user_id,
                "machine_id": self.machine,
                "start_at": (slot or self.slot).isoformat(),
            },
        )

    def test_booking_lifecycle_and_privacy(self):
        first = self.create(self.owner, self.owner_id)
        self.assertEqual(first.status_code, 201, first.text)
        booking_id = first.json()["id"]
        path = f"/api/bookings/{booking_id}"
        self.assertEqual(self.create(self.other, self.other_id).status_code, 409)
        schedule = self.client.get("/api/bookings/schedule").json()
        self.assertEqual(len(schedule), 1)
        self.assertEqual(set(schedule[0]), {"machine_id", "start_at", "end_at"})
        self.assertEqual(self.client.get("/api/bookings").status_code, 401)
        self.assertEqual(
            self.client.get("/api/bookings", headers=self.other).json(), []
        )
        self.assertEqual(self.client.get(path, headers=self.other).status_code, 403)
        next_slot = (self.slot + timedelta(hours=1)).isoformat()
        self.assertEqual(
            self.client.patch(
                path, headers=self.other, json={"start_at": next_slot}
            ).status_code,
            403,
        )
        self.assertEqual(self.client.delete(path, headers=self.other).status_code, 403)
        moved = self.client.patch(
            path, headers=self.owner, json={"start_at": next_slot}
        )
        self.assertEqual(moved.status_code, 200, moved.text)
        self.assertEqual(self.create(self.other, self.other_id).status_code, 201)
        self.assertEqual(self.client.delete(path, headers=self.owner).status_code, 204)
        self.assertEqual(len(self.client.get("/api/bookings/schedule").json()), 1)

    def test_admin_and_validation(self):
        path = f"/api/machines/{self.machine}"
        self.assertEqual(
            self.client.patch(
                path, headers=self.owner, json={"capacity": 8}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(path, headers=self.admin, json={"capacity": 8}).json()[
                "capacity"
            ],
            8,
        )
        self.assertEqual(
            self.client.patch(
                path, headers=self.admin, json={"is_under_maintenance": True}
            ).status_code,
            200,
        )
        self.assertEqual(self.create(self.owner, self.owner_id).status_code, 409)
        self.client.patch(
            path, headers=self.admin, json={"is_under_maintenance": False}
        )
        self.assertEqual(
            self.create(
                self.owner, self.owner_id, self.slot + timedelta(minutes=15)
            ).status_code,
            422,
        )
        self.assertEqual(self.create(self.owner, self.owner_id).status_code, 201)
        self.assertEqual(self.client.delete(path, headers=self.admin).status_code, 409)
        booking_id = self.client.get("/api/bookings", headers=self.owner).json()[0][
            "id"
        ]
        self.client.delete(f"/api/bookings/{booking_id}", headers=self.owner)
        self.assertEqual(self.client.delete(path, headers=self.admin).status_code, 204)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(
            self.client.patch(
                f"/api/laundries/{self.laundry_id}",
                headers=self.admin,
                json={"name": "Renamed"},
            ).json()["name"],
            "Renamed",
        )


if __name__ == "__main__":
    unittest.main()
