"""FastAPI application of the optional compute service (ADR-009, design doc §6.1).

Stateless and compute only: it receives already-authorized input from the app's TypeScript server, returns a
result defined by the Pydantic models, and keeps nothing. It has no database, ORM, DB binding or DB credential;
the TypeScript side validates the result against openapi.json and owns persistence.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Sequence
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.compute import ComputationError, summarize
from app.limits import BodySizeLimitMiddleware
from app.models import ErrorBody, ErrorDetail, ErrorResponse, HealthResponse, SummaryRequest, SummaryResponse
from app.settings import Settings

API_TITLE = "kata-compute"
API_VERSION = "0.0.0"

logger = logging.getLogger("kata_compute")

Summarizer = Callable[[Sequence[float]], SummaryResponse]


def get_summarizer() -> Summarizer:
    """Dependency so that tests (and later adapters) can substitute the computation."""
    return summarize


ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    413: {"model": ErrorResponse, "description": "Request body exceeds the byte limit"},
    422: {"model": ErrorResponse, "description": "Invalid input, or a result that cannot be represented"},
    500: {"model": ErrorResponse, "description": "Unexpected failure (no stack trace is returned)"},
}


def _error(status: int, body: ErrorBody) -> JSONResponse:
    return JSONResponse(status_code=status, content=ErrorResponse(error=body).model_dump(mode="json"))


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    app = FastAPI(
        title=API_TITLE,
        version=API_VERSION,
        description="Optional stateless compute service of a KataStudio app. Compute only: no database (ADR-009).",
        # No interactive docs: Swagger UI and ReDoc load assets from a CDN. The contract is the committed openapi.json.
        docs_url=None,
        redoc_url=None,
    )

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = [
            ErrorDetail(loc=[p for p in e.get("loc", ()) if isinstance(p, (str, int))], msg=str(e.get("msg", "")), type=str(e.get("type", "")))
            for e in exc.errors()
        ]
        return _error(422, ErrorBody(code="validation_error", message="request does not match the contract", details=details))

    @app.exception_handler(ComputationError)
    async def _computation(_: Request, exc: ComputationError) -> JSONResponse:
        return _error(422, ErrorBody(code="computation_error", message=str(exc)))

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = {404: "not_found", 405: "method_not_allowed", 413: "payload_too_large"}.get(exc.status_code, "http_error")
        status = exc.status_code if 400 <= exc.status_code < 500 else 500
        return _error(status, ErrorBody(code=code if status < 500 else "internal_error", message=str(exc.detail)))  # type: ignore[arg-type]

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        logger.error("unhandled error in compute service: %s", type(exc).__name__)
        return _error(500, ErrorBody(code="internal_error", message="internal error"))

    @app.get("/healthz", response_model=HealthResponse, operation_id="health", tags=["meta"])
    def health() -> HealthResponse:
        return HealthResponse(status="ok")

    @app.post(
        "/v1/summary",
        response_model=SummaryResponse,
        operation_id="summarize",
        tags=["compute"],
        summary="Descriptive statistics of a list of numbers",
        responses=ERROR_RESPONSES,
    )
    def summary(body: SummaryRequest, summarizer: Annotated[Summarizer, Depends(get_summarizer)]) -> SummaryResponse:
        # Plain `def`: FastAPI runs it in a worker thread, so a CPU-bound computation does not block the event loop.
        return summarizer(body.values)

    app.add_middleware(BodySizeLimitMiddleware, max_body_bytes=settings.max_body_bytes)
    return app


app = create_app()
