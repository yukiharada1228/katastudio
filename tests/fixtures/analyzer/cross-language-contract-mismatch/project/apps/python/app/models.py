"""Contract models (fixture)."""

from pydantic import BaseModel, ConfigDict, Field


class SummaryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    values: list[float] = Field(min_length=1, max_length=10000)


class SummaryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    count: int
    mean: float
    stdev: float
    note: str | None = None
