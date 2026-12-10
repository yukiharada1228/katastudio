from importlib import *  # noqa: F403

from app.loaders import load


def driver():
    return load("sqlite3")


def plugin(name: str):
    return import_module(name)  # noqa: F405
