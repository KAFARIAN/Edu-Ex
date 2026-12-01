"""Database access: Supabase Postgres when DATABASE_URL is set, otherwise a local SQLite file.

The rest of the app writes SQL with "?" placeholders; it is translated for Postgres here.
"""
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
POSTGRES = DATABASE_URL.startswith(("postgres://", "postgresql://"))
DB_PATH = Path(os.getenv("EXCHANGE_DB", Path(__file__).resolve().parents[1] / "exchange.db"))
LOCK_KEY = 727274  # one shared lock so credits or items cannot be used twice

ID = "BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY" if POSTGRES else "INTEGER PRIMARY KEY"
NOW = ("to_char(timezone('utc', now()), 'YYYY-MM-DD HH24:MI:SS')" if POSTGRES else "CURRENT_TIMESTAMP")
CREATED = f"created TEXT DEFAULT ({NOW})"
ITEM = ("country TEXT, area TEXT, title TEXT, level TEXT, syllabus TEXT, quantity INTEGER,"
        " category TEXT NOT NULL DEFAULT 'Books', price TEXT NOT NULL DEFAULT 'Medium'")

TABLES = {
    "requests": f"id {ID}, mode TEXT, requester TEXT, remaining INTEGER, verified INTEGER, {ITEM}",
    "listings": f"id {ID}, donor TEXT, edition_year INTEGER, condition TEXT, available INTEGER, {ITEM}",
    "deliveries": f"id {ID}, request_id INTEGER, listing_id INTEGER, quantity INTEGER,"
                  f" match_score DOUBLE PRECISION, multiplier DOUBLE PRECISION, credits INTEGER, status TEXT, {CREATED}",
    "orders": f"id {ID}, buyer TEXT, listing_id INTEGER, credits INTEGER, status TEXT, {CREATED}",
    "grants": f'id {ID}, "user" TEXT, credits INTEGER, note TEXT',
    "learning": "delivery_id INTEGER PRIMARY KEY, baseline DOUBLE PRECISION, baseline_learners INTEGER,"
                " followup DOUBLE PRECISION, followup_learners INTEGER",
    "model_versions": f"id {ID}, source TEXT, year INTEGER, csv TEXT, active INTEGER, {CREATED}",
    "profiles": f"user_id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL, {CREATED}",
}


class Row(dict):
    """Lets a Postgres row be read by column name or position, like sqlite3.Row."""

    def __getitem__(self, key):
        return list(self.values())[key] if isinstance(key, int) else super().__getitem__(key)


def _row_factory(cursor):
    names = [c.name for c in cursor.description or []]
    return lambda values: Row(zip(names, values))


class Postgres:
    def __init__(self, con):
        self.con = con

    def execute(self, sql: str, params=()):
        return self.con.execute(sql.replace("?", "%s"), tuple(params) or None)


if POSTGRES:
    from psycopg import IntegrityError
    from psycopg_pool import ConnectionPool

    # prepare_threshold=None keeps Supabase's connection pooler happy.
    _pool = ConnectionPool(DATABASE_URL, min_size=1, max_size=5, open=True, check=ConnectionPool.check_connection,
                           kwargs={"row_factory": _row_factory, "prepare_threshold": None})
else:
    from sqlite3 import IntegrityError


@contextmanager
def db(lock: bool = False):
    """One transaction: commits on success, rolls back on error."""
    if POSTGRES:
        with _pool.connection() as con:
            if lock:
                con.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK_KEY,))
            yield Postgres(con)
        return
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    try:
        with con:
            if lock:
                con.execute("BEGIN IMMEDIATE")
            yield con
    finally:
        con.close()


def add_missing_columns(con):
    """Upgrades a local SQLite database created by an earlier version."""
    for table in ("requests", "listings"):
        columns = [c[1] for c in con.execute(f"PRAGMA table_info({table})")]
        if "category" not in columns:
            con.execute(f"ALTER TABLE {table} ADD COLUMN category TEXT NOT NULL DEFAULT 'Books'")
        if "price" not in columns:
            con.execute(f"ALTER TABLE {table} ADD COLUMN price TEXT NOT NULL DEFAULT 'Medium'")


def create_tables():
    with db(lock=True) as con:
        for name, columns in TABLES.items():
            con.execute(f"CREATE TABLE IF NOT EXISTS {name}({columns})")
            if POSTGRES:
                # Supabase publishes tables through its own web API. Row level security with no
                # policies blocks that route; only this server (the table owner) can read or write.
                con.execute(f"ALTER TABLE {name} ENABLE ROW LEVEL SECURITY")
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS profiles_name ON profiles(name_key)")
        if not POSTGRES:
            add_missing_columns(con)
