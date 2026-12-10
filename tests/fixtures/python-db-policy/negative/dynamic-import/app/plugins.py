import importlib


def load(name: str):
    return importlib.import_module(name)


def load_driver(prefix: str):
    return __import__(f"{prefix}lite3")


LOADERS = [importlib.import_module]
loader = getattr(importlib, "import_module")
