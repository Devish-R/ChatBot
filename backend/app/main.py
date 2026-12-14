from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.aws import diagnose_aws_configuration
from app.config import Settings, get_settings
from app.models import User
from app.routes.auth import router as auth_router
from app.routes.conversations import router as conversations_router
from app.routes.documents import router as documents_router
from app.security import get_current_user


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()

    application = FastAPI(
        title=settings.APP_NAME,
        version="0.2.0",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
    )

    allowed_origins = [
        origin.strip()
        for origin in settings.FRONTEND_ORIGIN.split(",")
        if origin.strip()
    ]

    application.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @application.get("/api/health", tags=["Health"])
    def health_check() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/api/health/aws", tags=["Health"])
    def aws_diagnostics(
        _: User = Depends(get_current_user),
        current_settings: Settings = Depends(get_settings),
    ) -> dict:
        return diagnose_aws_configuration(current_settings)

    application.include_router(auth_router)
    application.include_router(documents_router)
    application.include_router(conversations_router)
    return application


app = create_app()
