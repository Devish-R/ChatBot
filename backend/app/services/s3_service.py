"""Private Amazon S3 storage helpers for user-owned PDF documents."""

from pathlib import Path
import re
from typing import Any
import uuid

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException, status

SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]")


def sanitize_filename(filename: str) -> str:
    """Strip directory components and unsafe characters from an uploaded filename."""
    base = Path(filename).name.strip() or "document.pdf"
    cleaned = SAFE_FILENAME_RE.sub("_", base)
    return cleaned[:180]


def build_s3_key(user_id: uuid.UUID, document_id: uuid.UUID, filename: str) -> str:
    """Build the private user-scoped S3 object key."""
    safe_name = sanitize_filename(filename)
    return f"users/{user_id}/documents/{document_id}/{safe_name}"


def upload_pdf_to_s3(
    s3_client: Any,
    bucket: str,
    s3_key: str,
    content: bytes,
) -> None:
    """Upload a PDF privately to S3 with server-side encryption."""
    try:
        s3_client.put_object(
            Bucket=bucket,
            Key=s3_key,
            Body=content,
            ContentType="application/pdf",
            ServerSideEncryption="AES256",
        )
    except (ClientError, BotoCoreError):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to store PDF in private cloud storage. Verify AWS S3 configuration.",
        )


def download_pdf_from_s3(
    s3_client: Any,
    bucket: str,
    s3_key: str,
) -> bytes:
    """Download a user's private PDF bytes from S3."""
    try:
        response = s3_client.get_object(Bucket=bucket, Key=s3_key)
        return response["Body"].read()
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("NoSuchKey", "404"):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document file was not found in storage.",
            )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to retrieve document from storage.",
        )
    except BotoCoreError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to retrieve document from storage.",
        )


def delete_pdf_from_s3(
    s3_client: Any,
    bucket: str,
    s3_key: str,
) -> None:
    """Delete a user's PDF object from S3."""
    try:
        s3_client.delete_object(Bucket=bucket, Key=s3_key)
    except (ClientError, BotoCoreError):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to delete document from cloud storage.",
        )

