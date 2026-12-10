import importlib as il


def load():
    return il.import_module("asyncpg")


def load_relative():
    return il.import_module(".dbapi2", package="sqlite3")
