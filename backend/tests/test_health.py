import pytest
from fastapi.testclient import TestClient

from app.api import health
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
