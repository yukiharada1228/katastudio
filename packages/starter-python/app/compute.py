"""The sample computation. Pure functions only: no I/O, no state, no database (ADR-009)."""

from __future__ import annotations

import math
import statistics
from collections.abc import Sequence

from app.models import SummaryResponse


class ComputationError(Exception):
    """Valid input whose result cannot be represented. Returned as 422 `computation_error`."""


def summarize(values: Sequence[float]) -> SummaryResponse:
    """count, mean, min, max and population stdev of finite values.

    The values are scaled by a power of two (exact for normal floats) so that |x| < 1 before summing and squaring:
    the sum in `fmean` and the squares in `pstdev` cannot overflow, and the results are scaled back. For finite input
    the mean lies in [min, max] and the population stdev is at most (max - min) / 2, so both are representable;
    `ComputationError` stays as a guard for a non-finite result, which is not expected for finite input.
    """
    if not values:
        raise ComputationError("at least one value is required")
    lo, hi = min(values), max(values)
    scale = max(abs(lo), abs(hi))
    if scale == 0:
        mean = stdev = 0.0
    else:
        exp = math.frexp(scale)[1]
        scaled = [math.ldexp(x, -exp) for x in values]
        try:
            scaled_mean = statistics.fmean(scaled)
            mean = math.ldexp(scaled_mean, exp)
            stdev = math.ldexp(statistics.pstdev(scaled, mu=scaled_mean), exp)
        except (OverflowError, ValueError) as exc:
            raise ComputationError("the result overflows a 64-bit float") from exc
    if not all(math.isfinite(x) for x in (mean, stdev)):
        raise ComputationError("the result overflows a 64-bit float")
    return SummaryResponse(count=len(values), mean=mean, min=lo, max=hi, stdev=stdev)
