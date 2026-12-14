"""Initializes backend/.env, auto-generates JWT_SECRET_KEY, and adds missing Phase 2 keys safely."""

from pathlib import Path
import re
import secrets


BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = BACKEND_DIR.parent
ENV_EXAMPLE_PATH = ROOT_DIR / ".env.example"
BACKEND_ENV_PATH = BACKEND_DIR / ".env"

PHASE2_DEFAULTS = {
    "AWS_ACCESS_KEY_ID": "",
    "AWS_SECRET_ACCESS_KEY": "",
    "AWS_SESSION_TOKEN": "",
    "AWS_REGION": "ap-south-1",
    "S3_BUCKET_NAME": "chatbot-bucket-537595753861-ap-south-1-an",
    "BEDROCK_EMBEDDING_MODEL_ID": "amazon.titan-embed-text-v2:0",
    "BEDROCK_EMBEDDING_DIMENSIONS": "1024",
    "BEDROCK_NOVA_MICRO_MODEL_ID": "apac.amazon.nova-micro-v1:0",
    "BEDROCK_NOVA_LITE_MODEL_ID": "apac.amazon.nova-lite-v1:0",
    "BEDROCK_NOVA_PRO_MODEL_ID": "apac.amazon.nova-pro-v1:0",
}


def ensure_jwt_secret(env_path: Path = BACKEND_ENV_PATH) -> tuple[bool, str]:
    """
    Ensure `env_path` exists, contains a non-empty `JWT_SECRET_KEY`, and includes
    Phase 2 configuration keys without overwriting any existing values.
    """
    if not env_path.exists():
        if ENV_EXAMPLE_PATH.exists():
            env_path.write_text(ENV_EXAMPLE_PATH.read_text(encoding="utf-8"), encoding="utf-8")
        else:
            env_path.write_text(
                "DATABASE_URL=\nJWT_SECRET_KEY=\nJWT_ALGORITHM=HS256\nJWT_EXPIRE_MINUTES=30\nFRONTEND_ORIGIN=http://localhost:5173\n",
                encoding="utf-8",
            )

    content = env_path.read_text(encoding="utf-8")
    generated = False
    match = re.search(r"(?m)^JWT_SECRET_KEY=(.*)$", content)

    if not (match and len(match.group(1).strip()) >= 32):
        new_secret = secrets.token_urlsafe(48)
        if match:
            content = re.sub(
                r"(?m)^JWT_SECRET_KEY=.*$",
                f"JWT_SECRET_KEY={new_secret}",
                content,
                count=1,
            )
        else:
            separator = "" if content.endswith("\n") or content == "" else "\n"
            content = f"{content}{separator}JWT_SECRET_KEY={new_secret}\n"
        generated = True

    added_keys: list[str] = []
    for key, default_val in PHASE2_DEFAULTS.items():
        if not re.search(rf"(?m)^{re.escape(key)}=", content):
            separator = "" if content.endswith("\n") or content == "" else "\n"
            content = f"{content}{separator}{key}={default_val}\n"
            added_keys.append(key)

    env_path.write_text(content, encoding="utf-8")

    parts: list[str] = []
    parts.append(
        f"Generated new JWT_SECRET_KEY in {env_path}."
        if generated
        else f"Existing JWT_SECRET_KEY preserved in {env_path}."
    )
    if added_keys:
        parts.append(f"Added missing Phase 2 keys: {', '.join(added_keys)}.")
    return generated, " ".join(parts)


def main() -> None:
    _, message = ensure_jwt_secret()
    print(message)


if __name__ == "__main__":
    main()
