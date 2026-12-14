"""Amazon Bedrock Runtime integration for Titan Embeddings V2 and Amazon Nova models."""

from collections.abc import Callable
import json
import random
import threading
import time
from typing import Any, TypeVar

from botocore.exceptions import BotoCoreError, ClientError, NoCredentialsError
from fastapi import HTTPException, status

from app.aws import get_bedrock_runtime_client
from app.config import Settings

T = TypeVar("T")

THROTTLE_ERROR_CODES = {
    "ThrottlingException",
    "TooManyRequestsException",
    "ServiceQuotaExceededException",
    "RequestLimitExceeded",
}

# Bound concurrent Bedrock embedding calls across background tasks to reduce throttling bursts
_EMBEDDING_SEMAPHORE = threading.Semaphore(2)

NOVA_MODEL_CATALOG: dict[str, dict[str, str]] = {
    "nova-micro": {
        "label": "Amazon Nova Micro",
        "description": "Fast, cost-efficient text responses",
    },
    "nova-lite": {
        "label": "Amazon Nova Lite",
        "description": "Balanced speed and reasoning",
    },
    "nova-pro": {
        "label": "Amazon Nova Pro",
        "description": "Highest accuracy for complex documents",
    },
}


def resolve_nova_model_id(selected_model: str, settings: Settings) -> str:
    """Map UI model key to the configured ap-south-1 Bedrock model/profile ID."""
    mapping = {
        "nova-micro": settings.BEDROCK_NOVA_MICRO_MODEL_ID.strip(),
        "nova-lite": settings.BEDROCK_NOVA_LITE_MODEL_ID.strip(),
        "nova-pro": settings.BEDROCK_NOVA_PRO_MODEL_ID.strip(),
    }
    if selected_model not in mapping:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported model selected. Choose Amazon Nova Micro, Lite, or Pro.",
        )
    model_id = mapping[selected_model]
    if not model_id:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Bedrock model ID for '{selected_model}' is not configured.",
        )
    return model_id


def _is_throttling_error(exc: ClientError) -> bool:
    code = exc.response.get("Error", {}).get("Code", "")
    http_status = exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
    return code in THROTTLE_ERROR_CODES or http_status == 429


def _invoke_with_backoff(
    fn: Callable[[], T],
    operation: str,
    max_attempts: int = 6,
    base_delay: float = 0.75,
    max_delay: float = 16.0,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> T:
    """Execute a Bedrock call with exponential backoff and full jitter on throttling."""
    for attempt in range(max_attempts):
        try:
            return fn()
        except ClientError as exc:
            if _is_throttling_error(exc) and attempt < max_attempts - 1:
                cap = min(max_delay, base_delay * (2**attempt))
                delay = random.uniform(0.1, cap)
                sleep_fn(delay)
                continue
            raise _handle_bedrock_error(exc, operation)
        except NoCredentialsError as exc:
            raise _handle_bedrock_error(exc, operation)
        except BotoCoreError as exc:
            if attempt < max_attempts - 1:
                cap = min(max_delay, base_delay * (2**attempt))
                sleep_fn(random.uniform(0.1, cap))
                continue
            raise _handle_bedrock_error(exc, operation)

    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=f"Amazon Bedrock rate limit reached during {operation}. Please try again shortly.",
    )


def _handle_bedrock_error(exc: Exception, operation: str) -> HTTPException:
    if isinstance(exc, NoCredentialsError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AWS credentials are not configured for Amazon Bedrock.",
        )
    if isinstance(exc, ClientError):
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("AccessDeniedException", "UnauthorizedOperation"):
            return HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Amazon Bedrock access denied while performing {operation}. Check IAM permissions and model access.",
            )
        if _is_throttling_error(exc):
            return HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Amazon Bedrock rate limit reached during {operation}. Please try again shortly.",
            )
        if code in ("ResourceNotFoundException", "ValidationException", "ModelNotReadyException"):
            return HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Configured Amazon Bedrock model is unavailable in this region ({code}).",
            )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Amazon Bedrock invocation failed during {operation}.",
    )


def generate_embedding(
    text: str,
    settings: Settings,
    bedrock_client: Any | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> list[float]:
    """Generate a normalized Titan Text Embeddings V2 vector with throttling retry."""
    client = bedrock_client or get_bedrock_runtime_client(settings)
    payload = json.dumps(
        {
            "inputText": text,
            "dimensions": settings.BEDROCK_EMBEDDING_DIMENSIONS,
            "normalize": True,
        }
    )

    def _call() -> list[float]:
        with _EMBEDDING_SEMAPHORE:
            response = client.invoke_model(
                modelId=settings.BEDROCK_EMBEDDING_MODEL_ID,
                contentType="application/json",
                accept="application/json",
                body=payload,
            )
        body = json.loads(response["body"].read())
        embedding = body.get("embedding")
        if not isinstance(embedding, list) or len(embedding) != settings.BEDROCK_EMBEDDING_DIMENSIONS:
            raise ValueError("Unexpected embedding vector dimensions returned by Bedrock.")
        return [float(x) for x in embedding]

    try:
        return _invoke_with_backoff(_call, "embedding generation", sleep_fn=sleep_fn)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to parse embedding response from Amazon Bedrock.",
        )


def invoke_nova_chat(
    selected_model: str,
    system_prompt: str,
    user_prompt: str,
    settings: Settings,
    bedrock_client: Any | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> str:
    """Invoke the selected Amazon Nova model via Bedrock Runtime Converse API."""
    model_id = resolve_nova_model_id(selected_model, settings)
    client = bedrock_client or get_bedrock_runtime_client(settings)

    def _call() -> str:
        response = client.converse(
            modelId=model_id,
            system=[{"text": system_prompt}],
            messages=[
                {
                    "role": "user",
                    "content": [{"text": user_prompt}],
                }
            ],
            inferenceConfig={
                "temperature": 0.1,
                "maxTokens": 1024,
            },
        )
        content_blocks = (
            response.get("output", {})
            .get("message", {})
            .get("content", [])
        )
        texts = [block.get("text", "") for block in content_blocks if isinstance(block, dict)]
        answer = "\n".join(t for t in texts if t).strip()
        if not answer:
            raise ValueError("Empty response text from Nova model.")
        return answer

    try:
        return _invoke_with_backoff(_call, "model inference", sleep_fn=sleep_fn)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to parse model response from Amazon Bedrock.",
        )
