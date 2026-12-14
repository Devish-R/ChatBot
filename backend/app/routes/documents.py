"""Protected PDF upload, status listing, and deletion endpoints."""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.aws import get_s3_client
from app.config import Settings, get_settings
from app.database import get_db, get_session_factory
from app.models import Document, User
from app.schemas import DocumentListResponse, DocumentResponse
from app.security import get_current_user
from app.services.document_pipeline import process_document_pipeline
from app.services.pdf_service import validate_pdf_upload
from app.services.s3_service import build_s3_key, delete_pdf_from_s3, sanitize_filename, upload_pdf_to_s3

router = APIRouter(prefix="/api/documents", tags=["Documents"])
MAX_FILES_PER_UPLOAD = 10


@router.post(
    "/upload",
    response_model=DocumentListResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload one or more PDF documents for private S3 storage and RAG indexing",
)
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentListResponse:
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least one PDF file to upload.",
        )

    if len(files) > MAX_FILES_PER_UPLOAD:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"You can upload a maximum of {MAX_FILES_PER_UPLOAD} PDF files per request.",
        )

    s3_client = get_s3_client(settings)
    session_factory = get_session_factory()
    created_docs: list[Document] = []
    pending_jobs: list[tuple[uuid.UUID, bytes]] = []

    for upload in files:
        raw_filename = upload.filename or "document.pdf"
        safe_name = sanitize_filename(raw_filename)
        content = await upload.read()

        page_count = validate_pdf_upload(
            filename=raw_filename,
            content_type=upload.content_type,
            data=content,
            max_size_bytes=settings.MAX_PDF_SIZE_BYTES,
        )

        doc_id = uuid.uuid4()
        s3_key = build_s3_key(current_user.id, doc_id, safe_name)

        upload_pdf_to_s3(
            s3_client=s3_client,
            bucket=settings.S3_BUCKET_NAME,
            s3_key=s3_key,
            content=content,
        )

        doc = Document(
            id=doc_id,
            user_id=current_user.id,
            filename=safe_name,
            s3_key=s3_key,
            status="uploaded",
            file_size=len(content),
            page_count=page_count,
        )
        db.add(doc)
        created_docs.append(doc)
        pending_jobs.append((doc_id, content))

    db.commit()
    for doc in created_docs:
        db.refresh(doc)

    for doc_id, pdf_bytes in pending_jobs:
        background_tasks.add_task(
            process_document_pipeline,
            doc_id,
            current_user.id,
            pdf_bytes,
            session_factory,
            settings,
        )

    return DocumentListResponse(
        documents=[DocumentResponse.model_validate(doc) for doc in created_docs]
    )


@router.get(
    "",
    response_model=DocumentListResponse,
    summary="List all PDF documents belonging to the authenticated user",
)
def list_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentListResponse:
    docs = db.scalars(
        select(Document)
        .where(Document.user_id == current_user.id)
        .order_by(Document.created_at.desc())
    ).all()
    return DocumentListResponse(
        documents=[DocumentResponse.model_validate(doc) for doc in docs]
    )


@router.get(
    "/{document_id}",
    response_model=DocumentResponse,
    summary="Get metadata and processing status for a single user-owned document",
)
def get_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DocumentResponse:
    doc = db.scalar(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == current_user.id,
        )
    )
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return DocumentResponse.model_validate(doc)


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a user-owned document from S3 and PostgreSQL",
)
def delete_document(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    doc = db.scalar(
        select(Document).where(
            Document.id == document_id,
            Document.user_id == current_user.id,
        )
    )
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    s3_client = get_s3_client(settings)
    delete_pdf_from_s3(
        s3_client=s3_client,
        bucket=settings.S3_BUCKET_NAME,
        s3_key=doc.s3_key,
    )

    db.delete(doc)
    db.commit()
    return {"message": "Document deleted successfully."}

