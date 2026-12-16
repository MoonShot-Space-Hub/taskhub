"""Postgres connection pool (direct connection to the Supabase database).

On serverless hosts every instance gets its own tiny pool that opens lazily and
drops idle connections quickly. Use Supabase's *transaction pooler* (port 6543)
there so many short-lived instances don't exhaust Postgres connections.
"""
from __future__ import annotations

import threading
from contextlib import contextmanager
from typing import Iterator

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import settings

_pool: ConnectionPool | None = None
_lock = threading.Lock()


def open_pool() -> None:
    global _pool
    with _lock:
        if _pool is None and settings.database_url:
            _pool = ConnectionPool(
                settings.database_url,
                min_size=0 if settings.serverless else 1,
                max_size=2 if settings.serverless else 5,
                max_idle=60 if settings.serverless else 600,
                open=True,
                # prepare_threshold=None keeps psycopg working behind the transaction pooler
                kwargs={"row_factory": dict_row, "prepare_threshold": None,
                        "options": "-c statement_timeout=60000"},
            )


def close_pool() -> None:
    global _pool
    with _lock:
        if _pool is not None:
            _pool.close()
            _pool = None


def is_configured() -> bool:
    return bool(settings.database_url)


@contextmanager
def connection() -> Iterator[Connection]:
    if _pool is None:
        open_pool()
    if _pool is None:
        raise RuntimeError("DATABASE_URL is not configured")
    with _pool.connection() as conn:
        yield conn
