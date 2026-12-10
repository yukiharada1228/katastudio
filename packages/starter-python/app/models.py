"""Request and response models: the HTTP contract of the compute service.

These models are the source of openapi.json (committed; `scripts/export_openapi.py --check` fails when they drift).
The TypeScript side validates responses against that contract before it stores anything (ADR-009, E11-02).
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

# Contract limit, part of openapi.json. The byte limit of a request body is a transport setting (app/settings.py).
MAX_VALUES = 10_000

FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]


class _Model(BaseModel):
    # Unknown fields are rejected so that a caller's typo is a 422 and not a silently ignored input.
    model_config = ConfigDict(extra="forbid", frozen=True)


class SummaryRequest(_Model):
    """Numbers to summarize."""

    values: list[FiniteFloat] = Field(min_length=1, max_length=MAX_VALUES, description="Finite numbers, 1 to 10000 items.")


class SummaryResponse(_Model):
    """Descriptive statistics of the input. `stdev` is the population standard deviation."""

    count: int = Field(ge=1)
    mean: float
    min: float
    max: float
    stdev: float = Field(ge=0)


class HealthResponse(_Model):
    status: Literal["ok"]


ErrorCode = Literal[
    "validation_error",  # 422: the request did not match the contract
    "computation_error",  # 422: valid input, but the result cannot be represented (e.g. overflow)
    "payload_too_large",  # 413: the request body exceeds the byte limit
    "not_found",  # 404
    "method_not_allowed",  # 405
    "http_error",  # any other 4xx raised by the framework
    "internal_error",  # 500: unexpected failure; no stack trace or input is echoed
]


class ErrorDetail(_Model):
    """One validation problem. The offending input value is not echoed back."""

    loc: list[str | int]
    msg: str
    type: str


class ErrorBody(_Model):
    code: ErrorCode
    message: str
    details: list[ErrorDetail] = Field(default_factory=list)


class ErrorResponse(_Model):
    """The only error shape the service returns."""

    error: ErrorBody
