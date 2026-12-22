import os

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
os.environ.setdefault("AGENT_MODEL", "test-model")

import api


class FakeAuth:
    def __init__(self, user_id: str | None) -> None:
        self.user_id = user_id

    def get_user(self, token: str):
        if token == "valid-token":
            return type("Result", (), {"user": type("User", (), {"id": self.user_id})()})()
        raise RuntimeError("invalid")


class FakeQuery:
    def __init__(self, role: str | None) -> None:
        self.role = role

    def select(self, _fields: str):
        return self

    def eq(self, _field: str, _value):
        return self

    def limit(self, _count: int):
        return self

    def execute(self):
        data = [{"role": self.role}] if self.role else []
        return type("Response", (), {"data": data})()


class FakeClient:
    def __init__(self, role: str | None) -> None:
        self.auth = FakeAuth("11111111-1111-1111-1111-111111111111")
        self.role = role

    def table(self, _name: str):
        return FakeQuery(self.role)


def test_authorize_derives_user_and_accepts_member(monkeypatch) -> None:
    monkeypatch.setattr(api, "client", FakeClient("member"))
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="valid-token")

    identity = api._authorize(credentials, "org-1")

    assert identity.user_id == "11111111-1111-1111-1111-111111111111"
    assert identity.role == "member"


def test_authorize_requires_admin(monkeypatch) -> None:
    monkeypatch.setattr(api, "client", FakeClient("member"))
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="valid-token")

    try:
        api._authorize(credentials, "org-1", require_admin=True)
        raise AssertionError("expected 403")
    except HTTPException as exc:
        assert exc.status_code == 403
