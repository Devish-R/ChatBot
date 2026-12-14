from datetime import datetime
import re
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

PASSWORD_SPECIAL_RE = re.compile(r"[^A-Za-z0-9]")


# ---------------------------------------------------------------------------
# Phase 1 — Authentication Schemas
# ---------------------------------------------------------------------------


class UserRegisterRequest(BaseModel):
    """Payload for new user registration."""

    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password_strength(cls, value: str) -> str:
        if not any(ch.isupper() for ch in value):
            raise ValueError("Password must include at least one uppercase letter.")
        if not any(ch.islower() for ch in value):
            raise ValueError("Password must include at least one lowercase letter.")
        if not any(ch.isdigit() for ch in value):
            raise ValueError("Password must include at least one number.")
        if not PASSWORD_SPECIAL_RE.search(value):
            raise ValueError("Password must include at least one special character.")
        return value

    @model_validator(mode="after")
    def validate_passwords_match(self) -> "UserRegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match.")
        return self


class UserLoginRequest(BaseModel):
    """Payload for user login."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class UserResponse(BaseModel):
    """Safe user profile returned by API responses (never includes password)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: EmailStr
    created_at: datetime


class RegisterResponse(BaseModel):
    """Response returned after successful registration."""

    message: str
    user: UserResponse


class TokenResponse(BaseModel):
    """Response returned after successful authentication."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class LogoutResponse(BaseModel):
    """Response returned after logout."""

    message: str


# ---------------------------------------------------------------------------
# Phase 2 — Documents, Models & RAG Chat Schemas
# ---------------------------------------------------------------------------


class DocumentResponse(BaseModel):
    """Metadata and processing status for an uploaded PDF."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    status: str
    error_message: str | None = None
    file_size: int
    page_count: int | None = None
    created_at: datetime
    updated_at: datetime


class DocumentListResponse(BaseModel):
    """List of documents owned by the authenticated user."""

    documents: list[DocumentResponse]


class ModelOption(BaseModel):
    """Available Amazon Nova model choice."""

    id: Literal["nova-micro", "nova-lite", "nova-pro"]
    label: str
    description: str


class SourceReference(BaseModel):
    """Document and page citation for a grounded AI response."""

    document_id: str
    filename: str
    page_number: int
    score: float | None = None


class ConversationCreateRequest(BaseModel):
    """Payload to start a new conversation pinned to a selected Nova model."""

    selected_model: Literal["nova-micro", "nova-lite", "nova-pro"]
    title: str | None = Field(default=None, max_length=200)


class ConversationResponse(BaseModel):
    """Conversation summary record."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    selected_model: str
    title: str
    created_at: datetime
    updated_at: datetime


class MessageResponse(BaseModel):
    """Single message within a conversation."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: str
    content: str
    sources: list[SourceReference]
    created_at: datetime


class ConversationDetailResponse(BaseModel):
    """Conversation metadata along with its ordered message history."""

    conversation: ConversationResponse
    messages: list[MessageResponse]


class ChatAskRequest(BaseModel):
    """User question submitted to a conversation."""

    question: str = Field(..., min_length=1, max_length=4000)

    @field_validator("question")
    @classmethod
    def clean_question(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Question cannot be empty.")
        return cleaned


class ChatAskResponse(BaseModel):
    """User message and AI-generated grounded response."""

    user_message: MessageResponse
    assistant_message: MessageResponse
