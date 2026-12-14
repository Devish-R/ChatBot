"""Shared AWS boto3 session, client factories, and safe credential diagnostics."""

from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError

from app.config import Settings


def create_boto3_session(settings: Settings) -> boto3.Session:
    """
    Create a boto3 Session using explicit backend/.env keys when provided,
    or fall back to the default AWS credential chain (IAM role in production).
    """
    access_key = (settings.AWS_ACCESS_KEY_ID or "").strip()
    secret_key = (settings.AWS_SECRET_ACCESS_KEY or "").strip()
    session_token = (settings.AWS_SESSION_TOKEN or "").strip() or None

    if access_key and secret_key:
        return boto3.Session(
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            aws_session_token=session_token,
            region_name=settings.AWS_REGION,
        )

    return boto3.Session(region_name=settings.AWS_REGION)


def get_s3_client(settings: Settings) -> Any:
    """Return a configured S3 client."""
    return create_boto3_session(settings).client("s3", region_name=settings.AWS_REGION)


def get_bedrock_runtime_client(settings: Settings) -> Any:
    """Return a configured Amazon Bedrock Runtime client."""
    return create_boto3_session(settings).client(
        "bedrock-runtime",
        region_name=settings.AWS_REGION,
    )


def diagnose_aws_configuration(settings: Settings) -> dict[str, Any]:
    """
    Safely verify AWS credentials and S3 bucket accessibility without exposing secrets.
    """
    has_explicit_keys = bool(
        (settings.AWS_ACCESS_KEY_ID or "").strip()
        and (settings.AWS_SECRET_ACCESS_KEY or "").strip()
    )
    auth_mode = "env_access_keys" if has_explicit_keys else "iam_role_or_default_chain"

    result: dict[str, Any] = {
        "region": settings.AWS_REGION,
        "s3_bucket": settings.S3_BUCKET_NAME,
        "auth_mode": auth_mode,
        "credentials_valid": False,
        "s3_accessible": False,
        "status": "error",
        "message": "",
    }

    try:
        session = create_boto3_session(settings)
        sts = session.client("sts", region_name=settings.AWS_REGION)
        sts.get_caller_identity()
        result["credentials_valid"] = True

        s3 = session.client("s3", region_name=settings.AWS_REGION)
        s3.head_bucket(Bucket=settings.S3_BUCKET_NAME)
        result["s3_accessible"] = True
        result["status"] = "ok"
        result["message"] = "AWS credentials and S3 bucket access verified."
    except NoCredentialsError:
        result["message"] = (
            "AWS credentials are missing. Configure AWS_ACCESS_KEY_ID and "
            "AWS_SECRET_ACCESS_KEY in backend/.env (or attach an IAM role)."
        )
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "ClientError")
        if not result["credentials_valid"]:
            result["message"] = f"AWS credential validation failed ({code})."
        else:
            result["message"] = f"S3 bucket check failed ({code})."
    except BotoCoreError as exc:
        result["message"] = f"AWS SDK configuration error ({type(exc).__name__})."

    return result

