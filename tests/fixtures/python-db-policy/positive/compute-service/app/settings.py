import os

HOST = os.environ.get("KATA_COMPUTE_HOST", "127.0.0.1")
PORT = int(os.getenv("KATA_COMPUTE_PORT", "8001"))
