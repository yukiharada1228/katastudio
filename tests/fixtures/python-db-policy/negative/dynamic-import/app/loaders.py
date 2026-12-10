import importlib
import importlib.util
import runpy

# Rebinding an import function: app/uses_alias.py calls it under another name.
load = importlib.import_module


class Registry:
    imp = importlib.import_module


def from_spec(path: str):
    spec = importlib.util.spec_from_file_location("plugin", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run(name: str):
    return runpy.run_module(name)
