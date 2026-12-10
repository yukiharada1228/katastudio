"""HTTP behaviour of the compute service: normal, edge (size limit), failure (error shape)."""

from __future__ import annotations

import math
import statistics
from collections.abc import Iterator, Sequence

import pytest
from fastapi.testclient import TestClient

from app.compute import ComputationError, summarize
from app.main import create_app, get_summarizer
from app.models import MAX_VALUES, ErrorResponse, SummaryResponse
from app.settings import Settings


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings())) as c:
        yield c


def assert_error(response, status: int, code: str) -> dict:
    assert response.status_code == status, response.text
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    ErrorResponse.model_validate(body)  # the one error shape of the contract
    assert body["error"]["code"] == code
    return body["error"]


# --- normal -----------------------------------------------------------------------------------------------------


def test_health(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_summary_returns_statistics(client: TestClient) -> None:
    values = [2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]
    response = client.post("/v1/summary", json={"values": values})
    assert response.status_code == 200, response.text
    body = SummaryResponse.model_validate(response.json())
    assert body == SummaryResponse(count=8, mean=5.0, min=2.0, max=9.0, stdev=2.0)


def test_summary_accepts_integers_and_the_maximum_count(client: TestClient) -> None:
    values = list(range(MAX_VALUES))
    response = client.post("/v1/summary", json={"values": values})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["count"] == MAX_VALUES
    assert math.isclose(body["mean"], statistics.fmean(values))
    assert math.isclose(body["stdev"], statistics.pstdev(values))


# --- input validation -------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("payload", "loc"),
    [
        ({"values": []}, ["body", "values"]),
        ({"values": ["x"]}, ["body", "values", 0]),
        ({"values": [1, None]}, ["body", "values", 1]),
        ({}, ["body", "values"]),
        ({"values": [1], "extra": True}, ["body", "extra"]),
        ({"values": list(range(MAX_VALUES + 1))}, ["body", "values"]),
    ],
    ids=["empty", "not-a-number", "null", "missing", "unknown-field", "too-many-values"],
)
def test_invalid_input_is_422_in_the_error_shape(client: TestClient, payload: dict, loc: list) -> None:
    error = assert_error(client.post("/v1/summary", json=payload), 422, "validation_error")
    assert [d["loc"] for d in error["details"]][0] == loc
    # the offending input is not echoed back
    assert all(set(d) == {"loc", "msg", "type"} for d in error["details"])


@pytest.mark.parametrize("token", ["NaN", "Infinity", "-Infinity"])
def test_non_finite_numbers_are_rejected(client: TestClient, token: str) -> None:
    response = client.post("/v1/summary", content=f'{{"values": [1, {token}]}}', headers={"content-type": "application/json"})
    assert_error(response, 422, "validation_error")


def test_malformed_json_is_422(client: TestClient) -> None:
    response = client.post("/v1/summary", content=b'{"values": [1,', headers={"content-type": "application/json"})
    assert_error(response, 422, "validation_error")


# --- edge: request size limit -----------------------------------------------------------------------------------


@pytest.fixture
def small_client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings(max_body_bytes=64))) as c:
        yield c


def test_body_over_the_limit_is_413(small_client: TestClient) -> None:
    payload = b'{"values": [' + b",".join(b"1" for _ in range(40)) + b"]}"
    assert len(payload) > 64
    error = assert_error(small_client.post("/v1/summary", content=payload, headers={"content-type": "application/json"}), 413, "payload_too_large")
    assert "64" in error["message"]


def test_chunked_body_over_the_limit_is_413(small_client: TestClient) -> None:
    def chunks() -> Iterator[bytes]:  # no Content-Length: the limit is enforced while reading
        yield b'{"values": ['
        for _ in range(40):
            yield b"1,"
        yield b"1]}"

    response = small_client.post("/v1/summary", content=chunks(), headers={"content-type": "application/json"})
    assert "content-length" not in response.request.headers
    assert_error(response, 413, "payload_too_large")


def test_body_at_the_limit_is_accepted(small_client: TestClient) -> None:
    head, tail = b'{"values": [1', b"]}"
    payload = head + b" " * (64 - len(head) - len(tail)) + tail
    assert len(payload) == 64
    response = small_client.post("/v1/summary", content=payload, headers={"content-type": "application/json"})
    assert response.status_code == 200, response.text


def test_default_limit_is_one_mebibyte() -> None:
    assert Settings().max_body_bytes == 1_048_576


# --- failure: errors during the computation ---------------------------------------------------------------------


def test_unexpected_exception_is_500_without_internals() -> None:
    app = create_app(Settings())

    def broken(_: Sequence[float]) -> SummaryResponse:
        raise RuntimeError("secret-internal-detail /home/user/path")

    app.dependency_overrides[get_summarizer] = lambda: broken
    with TestClient(app, raise_server_exceptions=False) as c:
        response = c.post("/v1/summary", json={"values": [1, 2]})
    error = assert_error(response, 500, "internal_error")
    assert "secret" not in response.text and "Traceback" not in response.text
    assert error["details"] == []


MAX_FLOAT = 1.7976931348623157e308


@pytest.mark.parametrize(
    ("values", "mean", "stdev"),
    [
        # the sum of squares overflows in a plain pstdev (ValueError on Python 3.14), but the results are representable
        ([1e200, -1e200], 0.0, 1e200),
        ([1e300, 0.0], 5e299, 5e299),
        ([1e160, 0.0], 5e159, 5e159),
        ([MAX_FLOAT, -MAX_FLOAT], 0.0, MAX_FLOAT),
        # the sum overflows in a plain fmean (OverflowError)
        ([1e308, 1e308, -1e308], 1e308 / 3, math.sqrt(8) / 3 * 1e308),
    ],
)
def test_large_finite_values_give_representable_results(
    client: TestClient, values: list[float], mean: float, stdev: float
) -> None:
    response = client.post("/v1/summary", json={"values": values})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mean"] == pytest.approx(mean, rel=1e-15, abs=0.0)
    assert body["stdev"] == pytest.approx(stdev, rel=1e-15)
    assert (body["min"], body["max"]) == (min(values), max(values))


def test_scaling_does_not_change_ordinary_results() -> None:
    for values in ([1.0, 2.0, 3.0, 4.0], [0.1, 0.2, 0.3], [-5.5, 1e-3, 42.0, 7.25], [3.0]):
        mean = statistics.fmean(values)
        result = summarize(values)
        assert result.mean == mean
        assert result.stdev == statistics.pstdev(values, mu=mean)


def test_computation_error_is_422_with_its_message() -> None:
    app = create_app(Settings())

    def unrepresentable(_: Sequence[float]) -> SummaryResponse:
        raise ComputationError("the result overflows a 64-bit float")

    app.dependency_overrides[get_summarizer] = lambda: unrepresentable
    with TestClient(app, raise_server_exceptions=False) as c:
        error = assert_error(c.post("/v1/summary", json={"values": [1, 2]}), 422, "computation_error")
    assert error["message"] == "the result overflows a 64-bit float"
    assert error["details"] == []


def test_unknown_path_and_method_use_the_error_shape(client: TestClient) -> None:
    assert_error(client.get("/nope"), 404, "not_found")
    assert_error(client.get("/v1/summary"), 405, "method_not_allowed")


def test_interactive_docs_are_disabled(client: TestClient) -> None:
    # Swagger UI / ReDoc would load assets from a CDN; the contract is the committed openapi.json.
    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404


# --- pure computation ------------------------------------------------------------------------------------------


def test_summarize_single_value() -> None:
    assert summarize([3.5]) == SummaryResponse(count=1, mean=3.5, min=3.5, max=3.5, stdev=0.0)


def test_summarize_rejects_empty_input() -> None:
    with pytest.raises(ComputationError):
        summarize([])


# --- settings ---------------------------------------------------------------------------------------------------


def test_settings_from_env() -> None:
    s = Settings.from_env({"KATA_COMPUTE_MAX_BODY_BYTES": "2048", "KATA_COMPUTE_PORT": "9000", "UNRELATED": "x"})
    assert (s.max_body_bytes, s.port, s.host) == (2048, 9000, "127.0.0.1")


@pytest.mark.parametrize("raw", ["0", "-1", "abc"])
def test_settings_reject_bad_integers(raw: str) -> None:
    with pytest.raises(ValueError, match="KATA_COMPUTE_MAX_BODY_BYTES"):
        Settings.from_env({"KATA_COMPUTE_MAX_BODY_BYTES": raw})
