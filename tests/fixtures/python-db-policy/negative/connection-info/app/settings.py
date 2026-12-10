import os

DATABASE_URL = os.getenv("DATABASE_URL")
CACHE = os.environ["REDIS_URL"]
FALLBACK = "sqlite:///data/app.db"
