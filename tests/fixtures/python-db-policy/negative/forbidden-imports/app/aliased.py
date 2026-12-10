def load():
    from importlib import import_module as im

    return im("asyncpg")
