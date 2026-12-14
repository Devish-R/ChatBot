"""Protected conversation management and RAG question-answering endpoints."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Conversation, Document, Message, User
from app.schemas import (
    ChatAskRequest,
    ChatAskResponse,
    ConversationCreateRequest,
    ConversationDetailResponse,
    ConversationResponse,
    MessageResponse,
    ModelOption,
)
from app.security import get_current_user
from app.services.bedrock_service import NOVA_MODEL_CATALOG
from app.services.rag_service import answer_question_from_documents

router = APIRouter(prefix="/api/conversations", tags=["Conversations"])


@router.get(
    "/models",
    response_model=list[ModelOption],
    summary="List available Amazon Nova models for conversation selection",
)
def list_available_models(
    _: User = Depends(get_current_user),
) -> list[ModelOption]:
    return [
        ModelOption(id=model_id, label=info["label"], description=info["description"])
        for model_id, info in NOVA_MODEL_CATALOG.items()  # type: ignore[arg-type]
    ]


@router.get(
    "",
    response_model=list[ConversationResponse],
    summary="List all conversations owned by the authenticated user",
)
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConversationResponse]:
    rows = db.scalars(
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
    ).all()
    return [ConversationResponse.model_validate(row) for row in rows]


@router.post(
    "",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new conversation pinned to a selected Nova model",
)
def create_conversation(
    payload: ConversationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    completed_count = db.scalar(
        select(func.count(Document.id)).where(
            Document.user_id == current_user.id,
            Document.status == "completed",
        )
    )
    if not completed_count:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload and process at least one PDF document before starting a conversation.",
        )

    title = (payload.title or "").strip() or "New Conversation"
    conversation = Conversation(
        user_id=current_user.id,
        selected_model=payload.selected_model,
        title=title[:200],
    )
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return ConversationResponse.model_validate(conversation)


@router.get(
    "/{conversation_id}",
    response_model=ConversationDetailResponse,
    summary="Get a conversation and its message history",
)
def get_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailResponse:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )

    messages = db.scalars(
        select(Message)
        .where(
            Message.conversation_id == conversation.id,
            Message.user_id == current_user.id,
        )
        .order_by(Message.created_at.asc())
    ).all()

    return ConversationDetailResponse(
        conversation=ConversationResponse.model_validate(conversation),
        messages=[MessageResponse.model_validate(msg) for msg in messages],
    )


@router.post(
    "/{conversation_id}/messages",
    response_model=ChatAskResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ask a question grounded strictly in the user's uploaded PDFs",
)
def ask_question(
    conversation_id: uuid.UUID,
    payload: ChatAskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ChatAskResponse:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )

    completed_count = db.scalar(
        select(func.count(Document.id)).where(
            Document.user_id == current_user.id,
            Document.status == "completed",
        )
    )
    if not completed_count:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No completed PDF documents are available to answer questions.",
        )

    answer_text, sources = answer_question_from_documents(
        db=db,
        user_id=current_user.id,
        conversation=conversation,
        question=payload.question,
        settings=settings,
    )

    user_msg = Message(
        conversation_id=conversation.id,
        user_id=current_user.id,
        role="user",
        content=payload.question,
        sources=[],
    )
    assistant_msg = Message(
        conversation_id=conversation.id,
        user_id=current_user.id,
        role="assistant",
        content=answer_text,
        sources=sources,
    )

    if conversation.title == "New Conversation":
        conversation.title = payload.question[:80]

    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    return ChatAskResponse(
        user_message=MessageResponse.model_validate(user_msg),
        assistant_message=MessageResponse.model_validate(assistant_msg),
    )


@router.delete(
    "/{conversation_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a user-owned conversation",
)
def delete_conversation(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    db.delete(conversation)
    db.commit()
    return {"message": "Conversation deleted successfully."}

