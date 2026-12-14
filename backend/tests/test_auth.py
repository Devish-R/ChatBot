from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import jwt

from app.config import Settings

VALID_PASSWORD = "StrongPassword1!"


def register_sample_user(
    client: TestClient,
    full_name: str = "Alex Morgan",
    email: str = "alex@company.com",
    password: str = VALID_PASSWORD,
    confirm_password: str = VALID_PASSWORD,
):
    return client.post(
        "/api/auth/register",
        json={
            "full_name": full_name,
            "email": email,
            "password": password,
            "confirm_password": confirm_password,
        },
    )


def test_register_success(client: TestClient) -> None:
    response = register_sample_user(client)
    assert response.status_code == 201
    data = response.json()
    assert data["message"] == "Account created successfully."
    assert data["user"]["email"] == "alex@company.com"
    assert data["user"]["full_name"] == "Alex Morgan"
    assert "id" in data["user"]
    assert "created_at" in data["user"]
    assert "password" not in data["user"]
    assert "password_hash" not in data["user"]


def test_register_duplicate_email(client: TestClient) -> None:
    first = register_sample_user(client, email="dup@company.com")
    assert first.status_code == 201

    second = register_sample_user(client, email="DUP@company.com")
    assert second.status_code == 409
    assert "already exists" in second.json()["detail"].lower()


def test_register_invalid_email(client: TestClient) -> None:
    response = register_sample_user(client, email="not-an-email")
    assert response.status_code == 422


def test_register_password_validation(client: TestClient) -> None:
    weak_response = register_sample_user(
        client,
        password="weak",
        confirm_password="weak",
    )
    assert weak_response.status_code == 422

    mismatch_response = register_sample_user(
        client,
        password=VALID_PASSWORD,
        confirm_password="DifferentPassword1!",
    )
    assert mismatch_response.status_code == 422


def test_login_success_and_jwt_claims(
    client: TestClient,
    test_settings: Settings,
) -> None:
    reg = register_sample_user(client)
    user_id = reg.json()["user"]["id"]

    login_res = client.post(
        "/api/auth/login",
        json={"email": "alex@company.com", "password": VALID_PASSWORD},
    )
    assert login_res.status_code == 200
    body = login_res.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 1800
    assert body["user"]["id"] == user_id

    decoded = jwt.decode(
        body["access_token"],
        test_settings.JWT_SECRET_KEY,
        algorithms=[test_settings.JWT_ALGORITHM],
    )
    assert decoded["sub"] == user_id
    assert decoded["exp"] - decoded["iat"] == 1800


def test_login_incorrect_password_and_unknown_email(client: TestClient) -> None:
    register_sample_user(client, email="real@company.com")

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "real@company.com", "password": "WrongPassword1!"},
    )
    unknown_email = client.post(
        "/api/auth/login",
        json={"email": "nobody@company.com", "password": VALID_PASSWORD},
    )

    assert wrong_pw.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_pw.json()["detail"] == unknown_email.json()["detail"]


def test_me_authenticated_success(client: TestClient) -> None:
    register_sample_user(client, email="me@company.com")
    login_res = client.post(
        "/api/auth/login",
        json={"email": "me@company.com", "password": VALID_PASSWORD},
    )
    token = login_res.json()["access_token"]

    me_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "me@company.com"


def test_me_unauthenticated_rejected(client: TestClient) -> None:
    res = client.get("/api/auth/me")
    assert res.status_code == 401


def test_me_invalid_signature_rejected(
    client: TestClient,
    test_settings: Settings,
) -> None:
    reg = register_sample_user(client, email="sig@company.com")
    user_id = reg.json()["user"]["id"]

    bad_token = jwt.encode(
        {
            "sub": user_id,
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        "completely-wrong-secret-key-that-does-not-match",
        algorithm=test_settings.JWT_ALGORITHM,
    )

    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {bad_token}"},
    )
    assert res.status_code == 401


def test_me_malformed_jwt_rejected(client: TestClient) -> None:
    res = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert res.status_code == 401


def test_me_expired_jwt_rejected(
    client: TestClient,
    test_settings: Settings,
) -> None:
    reg = register_sample_user(client, email="expired@company.com")
    user_id = reg.json()["user"]["id"]

    expired_token = jwt.encode(
        {
            "sub": user_id,
            "iat": datetime.now(timezone.utc) - timedelta(minutes=45),
            "exp": datetime.now(timezone.utc) - timedelta(minutes=15),
        },
        test_settings.JWT_SECRET_KEY,
        algorithm=test_settings.JWT_ALGORITHM,
    )

    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert res.status_code == 401
    assert "expired" in res.json()["detail"].lower()


def test_me_nonexistent_user_rejected(
    client: TestClient,
    test_settings: Settings,
) -> None:
    orphan_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "iat": datetime.now(timezone.utc),
            "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
        },
        test_settings.JWT_SECRET_KEY,
        algorithm=test_settings.JWT_ALGORITHM,
    )

    res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {orphan_token}"},
    )
    assert res.status_code == 401


def test_logout_endpoint(client: TestClient) -> None:
    res = client.post("/api/auth/logout")
    assert res.status_code == 200
    assert res.json()["message"] == "Logged out successfully."

