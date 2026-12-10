"""The service starts as a real process (`python -m app`) on 127.0.0.1 and answers over HTTP."""

from __future__ import annotations

import os
import socket
import subprocess
import sys
import time

import httpx2 as httpx

from scripts.export_openapi import ROOT


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_python_m_app_serves_on_loopback() -> None:
    port = _free_port()
    env = {k: v for k, v in os.environ.items() if not k.startswith("KATA_COMPUTE_")}
    env |= {"KATA_COMPUTE_PORT": str(port), "PYTHONUNBUFFERED": "1"}
    proc = subprocess.Popen([sys.executable, "-m", "app"], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        base = f"http://127.0.0.1:{port}"
        deadline = time.monotonic() + 20
        while True:
            assert proc.poll() is None, proc.stdout.read() if proc.stdout else "process exited"
            try:
                health = httpx.get(f"{base}/healthz", timeout=1)
                break
            except httpx.TransportError:
                if time.monotonic() > deadline:
                    raise
                time.sleep(0.1)
        assert health.status_code == 200 and health.json() == {"status": "ok"}
        assert "server" not in health.headers
        result = httpx.post(f"{base}/v1/summary", json={"values": [1, 2, 3]}, timeout=5)
        assert result.status_code == 200 and result.json()["mean"] == 2.0
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        if proc.stdout:
            proc.stdout.close()
