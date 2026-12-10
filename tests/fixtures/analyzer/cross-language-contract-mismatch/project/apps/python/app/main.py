"""Compute service (fixture). The analyzer reads the imports only; this file is never run."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING

from fastapi import FastAPI

from app.compute import summarize
from .models import SummaryRequest, SummaryResponse

if TYPE_CHECKING:
    from collections.abc import Sequence

    from app import settings

logger = logging.getLogger("fixture")
NOT_AN_IMPORT = "import app.secret_module"  # a string, not an edge

app = FastAPI(title="kata-compute", version="0.0.0")


@app.post("/v1/summary", response_model=SummaryResponse, operation_id="summarize")
def summary(body: SummaryRequest) -> SummaryResponse:
    return summarize(body.values)


@app.get("/healthz", operation_id="health")
def health() -> dict[str, str]:
    return {"status": "ok"}
