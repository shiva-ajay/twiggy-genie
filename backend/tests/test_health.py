import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url
from sqlalchemy.exc import OperationalError

from app.api import health
from app.api.deps import get_session
from app.db.session import use_shared_port
from app.main import app

client = TestClient(app)


def test_database_not_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(health, "get_engine", lambda: None)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "not_configured"}


def test_database_connected(monkeypatch: pytest.MonkeyPatch) -> None:
    async def ping(_: object) -> None:
        return None

    monkeypatch.setattr(health, "get_engine", lambda: object())
    monkeypatch.setattr(health, "ping_database", ping)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


def test_database_unreachable_hides_details(monkeypatch: pytest.MonkeyPatch) -> None:
    async def ping(_: object) -> None:
        raise ConnectionError("password=secret")

    monkeypatch.setattr(health, "get_engine", lambda: object())
    monkeypatch.setattr(health, "ping_database", ping)
    response = client.get("/health")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "unreachable"}


def test_customers_see_a_friendly_message_when_the_database_is_down() -> None:
    def no_session() -> None:
        raise OperationalError("select 1", {}, Exception("max clients reached, host 1.2.3.4"))

    app.dependency_overrides[get_session] = no_session
    try:
        response = client.get("/api/restaurants")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    message = "We're having trouble right now. Please try again in a moment."
    assert response.json() == {"error": {"code": "DATABASE_UNAVAILABLE", "message": message}}


def test_only_supabase_uses_the_shared_port() -> None:
    supabase = make_url("postgresql://me:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres")
    assert use_shared_port(supabase).port == 6543
    local = make_url("postgresql://me:pw@127.0.0.1:55432/postgres")
    assert use_shared_port(local) == local
