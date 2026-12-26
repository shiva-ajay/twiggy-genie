import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from app.core.config import get_settings
from app.core.security import create_token

JSON = {"Content-Type": "application/json"}
PASSWORD = "correct horse battery"
PROFILE = {"city": "Pune", "diet": "veg", "allergens": ["peanut"], "default_budget": 500}
NO_DETAILS = {"name": None, "phone": None, "gender": None, "avatar": None}
NO_PLACE = {"address": None, "lat": None, "lng": None}
EVAL_REQUEST = {"diet": "veg", "allergens": ["peanut"], "city": "Pune", "budget": 500}


def signup(client: TestClient, email: str = "asha@example.com", **changes: Any) -> Any:
    body = {"email": email, "password": PASSWORD, "profile": PROFILE} | changes
    return client.post("/api/auth/signup", json=body)


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def error_code(response: Any) -> str:
    return response.json()["error"]["code"]


def test_signup_login_and_profile(client: TestClient) -> None:
    created = signup(client, "Asha@Example.com")
    assert created.status_code == 201
    assert created.json()["email"] == "asha@example.com"
    assert "password" not in created.text

    login = client.post(
        "/api/auth/login", json={"email": "ASHA@example.com", "password": PASSWORD}
    )
    assert login.status_code == 200
    assert login.json()["user_id"] == created.json()["user_id"]

    profile = client.get("/api/profile", headers=bearer(login.json()["token"]))
    assert profile.json() == PROFILE | NO_DETAILS | NO_PLACE


def test_personal_details_are_saved(client: TestClient) -> None:
    headers = bearer(signup(client).json()["token"])
    details = {"name": " Asha Rao ", "phone": "+91 98765-43210", "gender": "female"}
    body = PROFILE | details | {"avatar": "woman-1"}
    assert client.put("/api/profile", json=body, headers=headers).status_code == 200

    saved = client.get("/api/profile", headers=headers).json()
    assert saved["name"] == "Asha Rao"
    assert saved["phone"] == "9876543210"
    assert (saved["gender"], saved["avatar"]) == ("female", "woman-1")


def test_password_is_stored_as_argon2id_hash(client: TestClient, database: Engine) -> None:
    signup(client, "a@example.com")
    signup(client, "b@example.com")
    with database.connect() as connection:
        hashes = connection.scalars(text("SELECT password_hash FROM users")).all()
    assert all(value.startswith("$argon2id$") and PASSWORD not in value for value in hashes)
    assert hashes[0] != hashes[1]  # same password, different salt


def test_duplicate_email_is_refused(client: TestClient, database: Engine) -> None:
    with ThreadPoolExecutor(4) as pool:
        codes = sorted(
            response.status_code
            for response in pool.map(lambda _: signup(client), range(4))
        )
    assert codes == [201, 409, 409, 409]
    assert error_code(signup(client, "ASHA@example.com")) == "EMAIL_TAKEN"
    with database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM users")) == 1


def test_wrong_password_and_unknown_email_look_the_same(client: TestClient) -> None:
    signup(client)
    wrong = client.post(
        "/api/auth/login", json={"email": "asha@example.com", "password": "wrong-pass"}
    )
    unknown = client.post(
        "/api/auth/login", json={"email": "nobody@example.com", "password": PASSWORD}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_closed_signup_keeps_existing_accounts(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    signup(client, "demo@example.com")
    monkeypatch.setattr(get_settings(), "signup_open", False)

    refused = signup(client, "stranger@example.com")
    assert refused.status_code == 403
    assert error_code(refused) == "SIGNUP_CLOSED"

    login = {"email": "demo@example.com", "password": PASSWORD}
    assert client.post("/api/auth/login", json=login).status_code == 200
    # The contest's tests need this endpoint, so it stays open.
    assert client.post("/api/eval/token", json=EVAL_REQUEST).status_code == 200


@pytest.mark.parametrize(
    "changes",
    [
        {"email": "not-an-email"},
        {"password": "short"},
        {"profile": PROFILE | {"diet": "vegan"}},
        {"profile": PROFILE | {"allergens": ["kiwi"]}},
        {"profile": PROFILE | {"city": "Kolkata"}},
        {"profile": PROFILE | {"default_budget": 0}},
        {"profile": PROFILE | {"lat": 18.5}},
        {"profile": PROFILE | {"address": "a\x00b"}},
        {"profile": PROFILE | {"name": "a\nb"}},
        {"profile": PROFILE | {"name": "a" * 81}},
        {"profile": PROFILE | {"phone": "12345"}},
        {"profile": PROFILE | {"phone": "1234567890"}},  # must start with 6 to 9
        {"profile": PROFILE | {"gender": "robot"}},
        {"profile": PROFILE | {"avatar": "../secret"}},
        {"profile": {"city": "Pune", "diet": "veg"}},  # allergens left out
    ],
)
def test_bad_signup_is_refused(client: TestClient, changes: dict[str, Any]) -> None:
    response = signup(client, **changes)
    assert response.status_code == 422
    assert error_code(response) == "INVALID_INPUT"


def test_errors_never_repeat_the_password(client: TestClient) -> None:
    response = client.post("/api/auth/signup", json={"password": "hunter2"})
    assert response.status_code == 422
    assert "hunter2" not in response.text


def test_broken_unicode_password_is_refused(client: TestClient) -> None:
    """This used to crash the server with a 500."""
    body = {"email": "a@example.com", "password": "\ud800aaaaaaaa", "profile": PROFILE}
    for path in ("/api/auth/signup", "/api/auth/login"):
        response = client.post(path, content=json.dumps(body), headers=JSON)
        assert response.status_code == 422
        assert error_code(response) == "INVALID_INPUT"


def test_every_error_has_the_same_format(client: TestClient) -> None:
    assert error_code(client.get("/api/nope")) == "NOT_FOUND"
    assert error_code(client.get("/api/auth/login")) == "METHOD_NOT_ALLOWED"
    not_text = client.post("/api/auth/login", content=b"\xff", headers=JSON)
    assert error_code(not_text) == "BAD_REQUEST"


def test_missing_body_is_named_in_the_error(client: TestClient) -> None:
    fields = client.post("/api/auth/login").json()["error"]["fields"]
    assert [item["field"] for item in fields] == ["body"]


def test_profile_update_changes_only_own_profile(client: TestClient) -> None:
    first = bearer(signup(client, "a@example.com").json()["token"])
    second = bearer(signup(client, "b@example.com").json()["token"])
    new = {
        "city": "mumbai",
        "diet": "jain",
        "allergens": ["Tree nut", "dairy", "dairy"],
        "address": " 12 Hill Road ",
        "lat": 19.05,
        "lng": 72.83,
    }
    updated = client.put("/api/profile", json=new, headers=first)
    assert updated.status_code == 200
    assert updated.json() == NO_DETAILS | {
        "city": "Mumbai",
        "diet": "jain",
        "allergens": ["dairy", "tree_nut"],
        "address": "12 Hill Road",
        "lat": 19.05,
        "lng": 72.83,
        "default_budget": None,
    }
    assert client.get("/api/profile", headers=first).json() == updated.json()
    assert client.get("/api/profile", headers=second).json()["diet"] == "veg"


def test_bad_tokens_are_refused(client: TestClient) -> None:
    account = signup(client).json()
    user_id = uuid.UUID(account["user_id"])
    claims = jwt.decode(account["token"], options={"verify_signature": False})
    secret = get_settings().jwt_secret.get_secret_value()
    now = datetime.now(UTC)
    bad_tokens = [
        "not-a-token",
        create_token(user_id, now - timedelta(seconds=1)),  # expired
        create_token(uuid.uuid4(), now + timedelta(days=1)),  # no such user
        jwt.encode(claims, "x" * 48, algorithm="HS256"),  # signed by someone else
        jwt.encode(claims, None, algorithm="none"),  # not signed
        jwt.encode(claims | {"iss": "other"}, secret, algorithm="HS256"),
        jwt.encode({"sub": claims["sub"]}, secret, algorithm="HS256"),  # never expires
    ]
    for token in bad_tokens:
        response = client.get("/api/profile", headers=bearer(token))
        assert response.status_code == 401, token
        assert response.headers["WWW-Authenticate"] == "Bearer"
    assert client.get("/api/profile").status_code == 401
    assert client.post("/api/auth/mcp-token").status_code == 401


def test_mcp_token_works(client: TestClient) -> None:
    token = signup(client).json()["token"]
    mcp = client.post("/api/auth/mcp-token", headers=bearer(token))
    assert mcp.status_code == 200
    assert client.get("/api/profile", headers=bearer(mcp.json()["token"])).status_code == 200


def test_eval_token_matches_the_brief(client: TestClient) -> None:
    first = client.post("/api/eval/token", json=EVAL_REQUEST)
    second = client.post("/api/eval/token", json=EVAL_REQUEST)
    assert first.status_code == 200
    assert list(first.json()) == ["token"]
    assert first.json() != second.json()  # a fresh user every time

    profile = client.get("/api/profile", headers=bearer(first.json()["token"])).json()
    assert profile == PROFILE | NO_DETAILS | NO_PLACE


def test_eval_token_accepts_every_sample_profile(client: TestClient) -> None:
    from app.db.seed import load_rows

    for intent in load_rows("intents.json"):
        response = client.post("/api/eval/token", json=intent["profile"])
        assert response.status_code == 200, intent
