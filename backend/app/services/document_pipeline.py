"""Background PDF processing pipeline: extraction, chunking, Titan embeddings, pgvector indexing."""

from typing import Any
import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings
from app.models import Document, DocumentChunk
from app.services.bedrock_service import generate_embedding
from app.services.pdf_service import chunk_pages, extract_pages_from_pdf


def _set_document_status(
    db: Session,
    document: Document,
    status: str,
    error_message: str | None = None,
) -> None:
    document.status = status
    document.error_message = error_message
    db.commit()


def process_document_pipeline(
    document_id: uuid.UUID,
    user_id: uuid.UUID,
    pdf_bytes: bytes,
    session_factory: sessionmaker[Session],
    settings: Settings,
    bedrock_client: Any | None = None,
) -> None:
    """
    Execute PDF text extraction, chunking, embedding generation, and vector indexing.
    Prevents duplicate indexing and marks status as 'completed' only after full commit.
    """
    db = session_factory()
    try:
        document = db.scalar(
            select(Document).where(
                Document.id == document_id,
                Document.user_id == user_id,
            )
        )
        if document is None:
            return

        _set_document_status(db, document, "extracting_text")
        pages = extract_pages_from_pdf(pdf_bytes)

        _set_document_status(db, document, "chunking")
        chunks = chunk_pages(pages)
        if not chunks:
            raise ValueError("No text chunks could be created from this PDF.")

        _set_document_status(db, document, "generating_embeddings")
        embedding_cache: dict[str, list[float]] = {}
        embeddings: list[list[float]] = []
        for chunk in chunks:
            cached = embedding_cache.get(chunk.content)
            if cached is None:
                cached = generate_embedding(
                    chunk.content,
                    settings,
                    bedrock_client=bedrock_client,
                )
                embedding_cache[chunk.content] = cached
            embeddings.append(cached)

        _set_document_status(db, document, "indexing")
        # Prevent duplicate indexing if the same document is reprocessed
        db.execute(
            delete(DocumentChunk).where(
                DocumentChunk.document_id == document.id,
                DocumentChunk.user_id == user_id,
            )
        )

        for chunk, vector in zip(chunks, embeddings):
            db.add(
                DocumentChunk(
                    document_id=document.id,
                    user_id=user_id,
                    chunk_index=chunk.chunk_index,
                    page_number=chunk.page_number,
                    content=chunk.content,
                    embedding=vector,
                )
            )

        document.status = "completed"
        document.error_message = None
        db.commit()
    except Exception as exc:
        db.rollback()
        document = db.scalar(
            select(Document).where(
                Document.id == document_id,
                Document.user_id == user_id,
            )
        )
        if document is not None:
            safe_detail = getattr(exc, "detail", None) or str(exc) or "Document processing failed."
            _set_document_status(db, document, "failed", error_message=str(safe_detail)[:500])
    finally:
        db.close()

