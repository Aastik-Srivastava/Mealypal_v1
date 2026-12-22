import os
from types import SimpleNamespace

os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key")
os.environ.setdefault("AGENT_MODEL", "test-model")

import api as agent_api
from fastapi.testclient import TestClient


USER_MEMBER = "11111111-1111-1111-1111-111111111111"
USER_ADMIN = "22222222-2222-2222-2222-222222222222"


class FakeAuth:
    users = {"member-token": USER_MEMBER, "admin-token": USER_ADMIN}

    def get_user(self, token: str):
        user_id = self.users.get(token)
        if user_id is None:
            raise ValueError("Invalid token")
        return SimpleNamespace(user=SimpleNamespace(id=user_id))


class FakeQuery:
    def __init__(self, client: "FakeSupabase") -> None:
        self.client = client
        self.filters: dict[str, object] = {}

    def select(self, _fields: str) -> "FakeQuery":
        return self

    def eq(self, field: str, value: object) -> "FakeQuery":
        self.filters[field] = value
        return self

    def limit(self, _count: int) -> "FakeQuery":
        return self

    def execute(self):
        membership = self.client.memberships.get(
            (self.filters.get("organization_id"), self.filters.get("user_id"))
        )
        if membership and membership["is_active"] == self.filters.get("is_active"):
            return SimpleNamespace(data=[{"role": membership["role"]}])
        return SimpleNamespace(data=[])


class FakeSupabase:
    def __init__(self) -> None:
        self.auth = FakeAuth()
        self.memberships = {
            ("org-1", USER_MEMBER): {"role": "member", "is_active": True},
            ("org-1", USER_ADMIN): {"role": "admin", "is_active": True},
        }

    def table(self, _name: str) -> FakeQuery:
        return FakeQuery(self)


class FakeGraph:
    def __init__(self) -> None:
        self.state = SimpleNamespace(
            values={"org_id": "org-1", "user_id": USER_ADMIN},
            next=("review",),
        )
        self.invoke_count = 0

    def get_state(self, _config: dict):
        return self.state

    def invoke(self, _command, _config: dict):
        self.invoke_count += 1
        self.state.next = ()
        return {
            "org_id": "org-1",
            "user_id": USER_ADMIN,
            "saved": 1,
            "skipped": 0,
            "skipped_items": [],
        }


class FakeDB:
    def log_agent_run(self, *_args, **_kwargs) -> None:
        pass


def setup_api(monkeypatch, graph: FakeGraph | None = None) -> TestClient:
    monkeypatch.setattr(agent_api, "client", FakeSupabase())
    monkeypatch.setattr(agent_api, "graph", graph or FakeGraph())
    monkeypatch.setattr(agent_api, "db", FakeDB())
    return TestClient(agent_api.app)


def test_coach_rejects_missing_and_invalid_bearer_tokens(monkeypatch) -> None:
    client = setup_api(monkeypatch)
    body = {"org_id": "org-1", "message": "Hello", "local_date": "2026-12-22"}

    assert client.post("/coach", json=body).status_code == 401
    response = client.post(
        "/coach",
        json=body,
        headers={"Authorization": "Bearer invalid-token"},
    )
    assert response.status_code == 401


def test_coach_rejects_non_member_organization(monkeypatch) -> None:
    client = setup_api(monkeypatch)

    response = client.post(
        "/coach",
        json={
            "org_id": "org-2",
            "message": "Hello",
            "local_date": "2026-12-22",
        },
        headers={"Authorization": "Bearer member-token"},
    )

    assert response.status_code == 403


def test_ingest_rejects_non_admin_member(monkeypatch) -> None:
    client = setup_api(monkeypatch)

    response = client.post(
        "/ingest",
        data={"org_id": "org-1", "week_start": "2026-12-21", "text": "Menu"},
        headers={"Authorization": "Bearer member-token"},
    )

    assert response.status_code == 403


def test_approve_rejects_non_admin_member_and_cross_org_thread(monkeypatch) -> None:
    graph = FakeGraph()
    client = setup_api(monkeypatch, graph)
    body = {"items": []}

    non_admin = client.post(
        "/ingest/thread-1/approve",
        json=body,
        headers={"Authorization": "Bearer member-token"},
    )
    assert non_admin.status_code == 403

    graph.state.values["org_id"] = "org-2"
    cross_org = client.post(
        "/ingest/thread-1/approve",
        json=body,
        headers={"Authorization": "Bearer admin-token"},
    )
    assert cross_org.status_code == 403
    assert graph.invoke_count == 0


def test_double_approval_returns_404_without_duplicate_save(monkeypatch) -> None:
    graph = FakeGraph()
    client = setup_api(monkeypatch, graph)
    headers = {"Authorization": "Bearer admin-token"}

    first = client.post(
        "/ingest/thread-1/approve",
        json={"items": []},
        headers=headers,
    )
    second = client.post(
        "/ingest/thread-1/approve",
        json={"items": []},
        headers=headers,
    )

    assert first.status_code == 200
    assert second.status_code == 404
    assert graph.invoke_count == 1
