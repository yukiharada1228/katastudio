"""The sample computation. Pure functions only: no I/O, no state, no database (ADR-009)."""

from __future__ import annotations

import math
import statistics
from collections.abc import Sequence

from app.models import SummaryResponse


class ComputationError(Exception):
    """Valid input whose result cannot be represented. Returned as 422 `computation_error`."""


def summarize(values: Sequence[float]) -> SummaryResponse:
    if not values:
        raise ComputationError("at least one value is required")
    try:
        mean = statistics.fmean(values)
        stdev = statistics.pstdev(values, mu=mean)
    except OverflowError as exc:
        raise ComputationError("the result overflows a 64-bit float") from exc
    lo, hi = min(values), max(values)
    if not all(math.isfinite(x) for x in (mean, stdev)):
        raise ComputationError("the result overflows a 64-bit float")
    return SummaryResponse(count=len(values), mean=mean, min=lo, max=hi, stdev=stdev)
