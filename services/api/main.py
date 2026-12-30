"""GraphMind FastAPI application entrypoint."""

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from services.api.core.config import get_settings
from services.api.core.database import engine
from services.api.core.exceptions import AppError
from services.api.core.logging import configure_logging, get_logger
from services.api.middleware.request_context import RequestContextMiddleware
from services.api.models import Base
from services.api.routes import (
    agents,
    auth,
    chat,
    comparisons,
    dashboard,
    discovery,
    documents,
    graph,
    health,
    library,
    projects,
    research_outputs,
    users,
)

settings = get_settings()
configure_logging(level=settings.log_level, log_format=settings.log_format)
logger = get_logger("graphmind.app")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info(
        "graphmind_starting",
        env=settings.app_env,
        database="sqlite" if settings.is_sqlite else "postgresql",
    )
    # In dev/test, ensure tables exist automatically; production uses Alembic migrations.
    if settings.app_env in ("development", "test"):
        Base.metadata.create_all(bind=engine)
    elif settings.is_production:
        for key_name, val in (
            ("JWT_SECRET_KEY", settings.jwt_secret_key),
            ("CSRF_SECRET_KEY", settings.csrf_secret_key),
        ):
            if len(val) < 32 or val.startswith("dev-only-"):
                logger.error("insecure_production_secret", key=key_name)
                raise RuntimeError(
                    f"{key_name} must be a strong random secret (>= 32 chars) in production."
                )
    yield
    logger.info("graphmind_stopping")


def create_app() -> FastAPI:
    app = FastAPI(
        title="GraphMind API",
        description=(
            "AI-Powered Research Intelligence, Knowledge Discovery & Agentic GraphRAG Platform."
        ),
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url="/redoc" if settings.app_env != "production" else None,
    )

    app.add_middleware(RequestContextMiddleware)
    safe_origins = [o for o in settings.cors_origin_list if o != "*"]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=safe_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization", "X-CSRF-Token", "X-Request-ID"],
    )

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                    "request_id": getattr(request.state, "request_id", None),
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # Strip raw submitted 'input' values and stringify 'ctx' exceptions so JSON never crashes
        sanitized_errors: list[dict[str, object]] = []
        first_msg = "Invalid request payload."
        for err in exc.errors():
            clean: dict[str, object] = {}
            for k, v in err.items():
                if k == "input":
                    continue
                if k == "ctx" and isinstance(v, dict):
                    clean[k] = {ck: str(cv) for ck, cv in v.items()}
                else:
                    clean[k] = v
            sanitized_errors.append(clean)
            if first_msg == "Invalid request payload." and isinstance(err.get("msg"), str):
                first_msg = err["msg"].removeprefix("Value error, ")
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": first_msg,
                    "details": {"fields": sanitized_errors},
                    "request_id": getattr(request.state, "request_id", None),
                }
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_exception", path=request.url.path, error=str(exc))
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected error occurred.",
                    "details": {},
                    "request_id": getattr(request.state, "request_id", None),
                }
            },
        )

    prefix = "/api/v1"
    app.include_router(health.router, prefix=prefix)
    app.include_router(auth.router, prefix=prefix)
    app.include_router(users.router, prefix=prefix)
    app.include_router(dashboard.router, prefix=prefix)
    app.include_router(projects.router, prefix=prefix)
    app.include_router(discovery.router, prefix=prefix)
    app.include_router(library.router, prefix=prefix)
    app.include_router(documents.router, prefix=prefix)
    app.include_router(chat.router, prefix=prefix)
    app.include_router(comparisons.router, prefix=prefix)
    app.include_router(graph.router, prefix=prefix)
    app.include_router(agents.router, prefix=prefix)
    app.include_router(research_outputs.router, prefix=prefix)

    # Serve built React SPA when present (single-origin production container)
    spa_dir = Path("apps/web/dist")
    if spa_dir.is_dir():
        assets_dir = spa_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):  # type: ignore[no-untyped-def]
            if full_path.startswith("api/"):
                return JSONResponse(
                    status_code=404,
                    content={"error": {"code": "NOT_FOUND", "message": "Endpoint not found."}},
                )
            candidate = (spa_dir / full_path).resolve()
            if full_path and candidate.is_file() and spa_dir.resolve() in candidate.parents:
                return FileResponse(str(candidate))
            return FileResponse(str(spa_dir / "index.html"))

    return app


app = create_app()
