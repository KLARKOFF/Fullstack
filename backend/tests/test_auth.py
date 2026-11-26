"""API tests against an isolated SQLite database; PostgreSQL is not modified."""

import os
import tempfile
import unittest
from datetime import UTC, datetime, timedelta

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


if __name__ == "__main__":
    unittest.main()
