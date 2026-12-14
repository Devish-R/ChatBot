"""Retrieval-Augmented Generation (RAG) workflow with strict PDF grounding."""

from dataclasses import dataclass
import math
from typing import Any
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Conversation, Document, DocumentChunk
from app.services.bedrock_service import generate_embedding, invoke_nova_chat

STRICT_SYSTEM_PROMPT = (
    "You are an AI document assistant. Answer questions only using the supplied retrieved "
    "document context. If the context does not contain sufficient information to answer the "
    "question, respond clearly: The requested information was not found in your uploaded "
    "documents. Do not use external knowledge, assumptions, or fabricated facts. Provide "
    "document names and page numbers for supported answers whenever available."
)

NOT_FOUND_ANSWER = "The requested information was not found in your uploaded documents."


@dataclass(frozen=True)
class RetrievedChunk:
    document_id: uuid.UUID
    filename: str
    page_number: int
    content: str
    similarity: float


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def retrieve_relevant_chunks(
    db: Session,
    user_id: uuid.UUID,
    query_embedding: list[float],
    settings: Settings,
) -> list[RetrievedChunk]:
    """
    Search completed document chunks belonging strictly to `user_id`.
    Uses pgvector cosine distance on PostgreSQL and Python cosine similarity on SQLite tests.
    """
    dialect_name = db.bind.dialect.name if db.bind is not None else "sqlite"

    if dialect_name == "postgresql":
        distance_expr = DocumentChunk.embedding.cosine_distance(query_embedding)
        stmt = (
            select(
                DocumentChunk.document_id,
                Document.filename,
                DocumentChunk.page_number,
                DocumentChunk.content,
                (1.0 - distance_expr).label("similarity"),
            )
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(
                DocumentChunk.user_id == user_id,
                Document.user_id == user_id,
                Document.status == "completed",
            )
            .order_by(distance_expr.asc())
            .limit(settings.RAG_TOP_K)
        )
        rows = db.execute(stmt).all()
        candidates = [
            RetrievedChunk(
                document_id=row.document_id,
                filename=row.filename,
                page_number=row.page_number,
                content=row.content,
                similarity=float(row.similarity),
            )
            for row in rows
        ]
    else:
        stmt = (
            select(
                DocumentChunk.document_id,
                Document.filename,
                DocumentChunk.page_number,
                DocumentChunk.content,
                DocumentChunk.embedding,
            )
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(
                DocumentChunk.user_id == user_id,
                Document.user_id == user_id,
                Document.status == "completed",
            )
        )
        rows = db.execute(stmt).all()
        scored = [
            RetrievedChunk(
                document_id=row.document_id,
                filename=row.filename,
                page_number=row.page_number,
                content=row.content,
                similarity=_cosine_similarity(query_embedding, list(row.embedding)),
            )
            for row in rows
        ]
        scored.sort(key=lambda item: item.similarity, reverse=True)
        candidates = scored[: settings.RAG_TOP_K]

    return [
        chunk
        for chunk in candidates
        if chunk.similarity >= settings.RAG_RELEVANCE_THRESHOLD
    ]


def answer_question_from_documents(
    db: Session,
    user_id: uuid.UUID,
    conversation: Conversation,
    question: str,
    settings: Settings,
    bedrock_client: Any | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    """
    Run the complete RAG flow for an authenticated user and conversation.

    Returns:
        (answer_text, source_references)
    """
    query_embedding = generate_embedding(
        question,
        settings,
        bedrock_client=bedrock_client,
    )
    relevant_chunks = retrieve_relevant_chunks(
        db=db,
        user_id=user_id,
        query_embedding=query_embedding,
        settings=settings,
    )

    if not relevant_chunks:
        return NOT_FOUND_ANSWER, []

    context_blocks = [
        f"[Source: {chunk.filename} | Page {chunk.page_number}]\n{chunk.content}"
        for chunk in relevant_chunks
    ]
    user_prompt = (
        "Retrieved Document Context:\n\n"
        + "\n\n---\n\n".join(context_blocks)
        + f"\n\nUser Question: {question}"
    )

    answer = invoke_nova_chat(
        selected_model=conversation.selected_model,
        system_prompt=STRICT_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        settings=settings,
        bedrock_client=bedrock_client,
    )

    if NOT_FOUND_ANSWER.lower() in answer.lower():
        return answer, []

    seen: set[tuple[str, int]] = set()
    sources: list[dict[str, Any]] = []
    for chunk in relevant_chunks:
        key = (str(chunk.document_id), chunk.page_number)
        if key in seen:
            continue
        seen.add(key)
        sources.append(
            {
                "document_id": str(chunk.document_id),
                "filename": chunk.filename,
                "page_number": chunk.page_number,
                "score": round(chunk.similarity, 4),
            }
        )

    return answer, sources

