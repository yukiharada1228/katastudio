"""Standard-library computation modules are allowed."""

import math
import statistics
from decimal import Decimal
from fractions import Fraction


def summary(values: list[float]) -> dict[str, float]:
    return {"mean": statistics.fmean(values), "hypot": math.hypot(*values)}


def exact_mean(values: list[str]) -> Fraction:
    return sum((Fraction(Decimal(v)) for v in values), Fraction(0)) / len(values)
