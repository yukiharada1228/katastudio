"""Pure computation (fixture)."""

from __future__ import annotations

import statistics

from pydantic_core import PydanticCustomError

from app.models import SummaryResponse


def summarize(values: list[float]) -> SummaryResponse:
    if not values:
        raise PydanticCustomError("empty", "at least one value")
    return SummaryResponse(count=len(values), mean=statistics.fmean(values), stdev=statistics.pstdev(values))
