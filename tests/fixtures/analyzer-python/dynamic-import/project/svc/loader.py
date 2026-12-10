"""Loads plugins by name (fixture). None of these calls is an edge: dynamic imports are never resolved."""

import importlib
import importlib as il
import runpy
from importlib import import_module as load

from . import plugins
from .plugins import csv_plugin
from .. import outside_the_root
from .missing import thing


def by_name(name: str) -> object:
    return importlib.import_module(f"svc.plugins.{name}")


def literal() -> object:
    return il.import_module("svc.plugins.csv_plugin")


def legacy(name: str) -> object:
    return __import__(name)


def aliased() -> object:
    return load("svc.plugins.csv_plugin")


def script() -> object:
    return runpy.run_module("svc.plugins.csv_plugin")
