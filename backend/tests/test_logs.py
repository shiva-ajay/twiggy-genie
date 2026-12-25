import logging

import pytest
from fastapi.testclient import TestClient

from tests.test_accounts import PASSWORD, bearer, signup


def test_logs_say_what_happened_without_secrets(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="app")
    account = signup(client, "asha@example.com").json()
    for email, password in [
        ("asha@example.com", PASSWORD),
        ("asha@example.com", "wrong-pass"),
        ("nobody@example.com", PASSWORD),
    ]:
        client.post("/api/auth/login", json={"email": email, "password": password})
    client.get("/api/profile", headers=bearer("bad-token"))
    client.post("/api/auth/mcp-token", headers=bearer(account["token"]))

    user_id = account["user_id"]
    for expected in [
        f"Signup: user {user_id}",
        f"Login: user {user_id}",
        f"Login failed: wrong password for user {user_id}",
        "Login failed: unknown email",
        "Token refused",
        f"MCP token created: user {user_id}",
        "POST /api/auth/login -> 200",
        "POST /api/auth/login -> 401",
    ]:
        assert expected in caplog.text
    for secret in [PASSWORD, "wrong-pass", "bad-token", account["token"], "@example.com"]:
        assert secret not in caplog.text


def test_path_cannot_fake_a_log_line(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="app")
    client.get("/api/x%0ALogin: user fake")
    assert all("\n" not in record.getMessage() for record in caplog.records)
