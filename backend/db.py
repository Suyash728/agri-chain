import asyncio
import os
import time
import sqlite3
import logging
import pathlib
from typing import Optional, Any, Callable, TypeVar
from dotenv import load_dotenv

from common import PARTICIPANT_ADDRESSES, ROLE_LABELS, ROLE_TO_ONCHAIN_MAP

logger = logging.getLogger("agrichain.db")

ROOT_DIR = pathlib.Path(__file__).resolve().parents[1]
load_dotenv(dotenv_path=ROOT_DIR / ".env")

DB_PATH = pathlib.Path(os.getenv("SQLITE_DB_PATH") or (pathlib.Path(__file__).resolve().parent / "agrichain.db"))
MIGRATION_PATH = pathlib.Path(__file__).resolve().parent / "migrations" / "001_initial_schema.sql"

T = TypeVar("T")

SQLITE_SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA synchronous=NORMAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS role_wallets (
    role                 TEXT PRIMARY KEY,
    display_name         TEXT NOT NULL,
    onchain_role         TEXT NOT NULL,
    address              TEXT NOT NULL,
    balance_paise        INTEGER NOT NULL DEFAULT 0,
    total_credited_paise INTEGER NOT NULL DEFAULT 0,
    total_debited_paise  INTEGER NOT NULL DEFAULT 0,
    updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS batches (
    batch_id                        TEXT PRIMARY KEY,
    crop_name                       TEXT NOT NULL,
    category                        TEXT NOT NULL DEFAULT 'vegetables',
    origin_farm                     TEXT NOT NULL,
    harvest_date                    TEXT NOT NULL,
    quantity_kg                     REAL NOT NULL DEFAULT 500.0,
    farmer_name                     TEXT NOT NULL DEFAULT 'Farmer',
    farmer_base_price_paise         INTEGER NOT NULL DEFAULT 0,
    active_price_paise              INTEGER NOT NULL DEFAULT 0,
    current_state                   TEXT NOT NULL DEFAULT 'REGISTERED',
    current_holder_role             TEXT NOT NULL DEFAULT 'farmer',
    current_holder_address          TEXT,
    is_spoiled                      INTEGER NOT NULL DEFAULT 0,
    total_spoilage_deduction_paise  INTEGER NOT NULL DEFAULT 0,
    shelf_life_days                 INTEGER NOT NULL DEFAULT 7,
    intake_at                       TEXT,
    expires_at                      TEXT,
    created_tx_hash                 TEXT,
    created_block_number            INTEGER,
    created_at                      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_batches_state_created ON batches(current_state, created_at DESC);

CREATE TABLE IF NOT EXISTS custody_events (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id         TEXT NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    from_role        TEXT,
    to_role          TEXT NOT NULL,
    from_holder      TEXT,
    to_holder        TEXT NOT NULL,
    from_address     TEXT,
    to_address       TEXT,
    state            TEXT NOT NULL,
    price_paise      INTEGER NOT NULL DEFAULT 0,
    asking_price_paise INTEGER NOT NULL DEFAULT 0,
    tx_hash          TEXT,
    block_number     INTEGER,
    gas_used         INTEGER DEFAULT 0,
    occurred_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_custody_batch_id ON custody_events(batch_id, id);
CREATE INDEX IF NOT EXISTS idx_custody_state ON custody_events(state, id DESC);

CREATE TABLE IF NOT EXISTS wallet_transactions (
    id                         INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id                   TEXT,
    tx_hash                    TEXT NOT NULL,
    block_number               INTEGER,
    gas_used                   INTEGER DEFAULT 0,
    event_type                 TEXT NOT NULL,
    actor_role                 TEXT NOT NULL,
    buyer_role                 TEXT,
    seller_role                TEXT,
    buyer_address              TEXT,
    seller_address             TEXT,
    amount_paise               INTEGER NOT NULL DEFAULT 0,
    buyer_balance_after_paise  INTEGER,
    seller_balance_after_paise INTEGER,
    stage                      TEXT,
    remark                     TEXT,
    contract_name              TEXT,
    function_name              TEXT,
    params_json                TEXT,
    occurred_at                TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_wtx_batch ON wallet_transactions(batch_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_wtx_roles ON wallet_transactions(buyer_role, seller_role, actor_role, id DESC);
CREATE INDEX IF NOT EXISTS idx_wtx_block ON wallet_transactions(block_number DESC, id DESC);

CREATE TABLE IF NOT EXISTS spoilage_reports (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id           TEXT NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    reporter_role      TEXT NOT NULL,
    reporter_address   TEXT,
    stage              TEXT NOT NULL,
    deduction_bps      INTEGER NOT NULL,
    price_before_paise INTEGER NOT NULL,
    price_after_paise  INTEGER NOT NULL,
    deduction_paise    INTEGER NOT NULL,
    remark             TEXT NOT NULL,
    tx_hash            TEXT,
    block_number       INTEGER,
    gas_used           INTEGER DEFAULT 0,
    reported_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_spoilage_batch ON spoilage_reports(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS readings (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id      TEXT NOT NULL,
    device_id     TEXT,
    temp_c        REAL NOT NULL,
    humidity_pct  REAL NOT NULL,
    record_hash   TEXT,
    tamper        INTEGER DEFAULT 0,
    shock_delta   INTEGER DEFAULT 0,
    verdict       TEXT NOT NULL,
    reason        TEXT,
    tx_hash       TEXT,
    block_number  INTEGER,
    measured_at   TEXT,
    received_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_readings_batch_id ON readings(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS policy (
    crop_name       TEXT PRIMARY KEY,
    min_temp_c      REAL NOT NULL,
    max_temp_c      REAL NOT NULL,
    min_humidity    REAL NOT NULL,
    max_humidity    REAL NOT NULL,
    shelf_life_days INTEGER NOT NULL DEFAULT 7
);

CREATE TABLE IF NOT EXISTS batch_documents (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id      TEXT NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    doc_type      TEXT NOT NULL,
    ipfs_cid      TEXT NOT NULL,
    file_name     TEXT NOT NULL,
    uploaded_at   TEXT NOT NULL DEFAULT (datetime('now')),
    tx_hash       TEXT,
    block_number  INTEGER
);
CREATE INDEX IF NOT EXISTS idx_docs_batch_id ON batch_documents(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS batch_reviews (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id         TEXT NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
    rating           INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comment          TEXT,
    freshness_score  INTEGER,
    reviewer_address TEXT,
    created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_reviews_batch_id ON batch_reviews(batch_id, id DESC);

CREATE TABLE IF NOT EXISTS iot_devices (
    device_id        TEXT PRIMARY KEY,
    label            TEXT,
    kind             TEXT NOT NULL DEFAULT 'HARDWARE',
    registered_at    TEXT NOT NULL,
    last_seen_epoch  REAL
);

CREATE TABLE IF NOT EXISTS device_assignments (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id        TEXT NOT NULL,
    batch_id         TEXT NOT NULL,
    assigned_at      TEXT NOT NULL,
    unassigned_at    TEXT,
    assigned_by      TEXT,
    unassign_reason  TEXT
);
CREATE INDEX IF NOT EXISTS idx_device_assignments_device ON device_assignments(device_id, unassigned_at);
CREATE INDEX IF NOT EXISTS idx_device_assignments_batch ON device_assignments(batch_id, unassigned_at);

CREATE TABLE IF NOT EXISTS device_telemetry (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id        TEXT NOT NULL,
    batch_id         TEXT,
    received_at      TEXT NOT NULL,
    measured_at      TEXT,
    source           TEXT,
    temp_c           REAL,
    humidity_pct     REAL,
    shocks           INTEGER,
    shock_delta      INTEGER,
    tamper           INTEGER,
    gps_fix          INTEGER,
    latitude         REAL,
    longitude        REAL,
    voc_ppm          REAL,
    light_lux        REAL,
    verdict          TEXT,
    reading_id       INTEGER
);
CREATE INDEX IF NOT EXISTS idx_device_telemetry_batch ON device_telemetry(batch_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_device_telemetry_device ON device_telemetry(device_id, id DESC);
"""

DEFAULT_POLICIES = [
    ("tomato", 2.0, 8.0, 85.0, 95.0, 6),
    ("mango", 10.0, 15.0, 85.0, 90.0, 8),
    ("wheat", 15.0, 30.0, 40.0, 70.0, 90),
    ("rice", 15.0, 30.0, 40.0, 70.0, 180),
    ("potato", 4.0, 12.0, 85.0, 95.0, 21),
    ("apple", -1.0, 4.0, 90.0, 95.0, 14),
    ("banana", 12.0, 15.0, 85.0, 90.0, 5),
    ("turmeric", 15.0, 25.0, 50.0, 70.0, 120),
    ("strawberry", 0.0, 4.0, 90.0, 95.0, 3),
    ("toor daal", 15.0, 30.0, 40.0, 70.0, 180),
    ("toor dal", 15.0, 30.0, 40.0, 70.0, 180),
    ("moong daal", 15.0, 30.0, 40.0, 70.0, 180),
    ("moong dal", 15.0, 30.0, 40.0, 70.0, 180),
    ("almonds", 15.0, 30.0, 40.0, 70.0, 180),
    ("cashews", 15.0, 30.0, 40.0, 70.0, 180),
    ("bajra", 15.0, 30.0, 40.0, 70.0, 120),
    ("peanuts", 15.0, 30.0, 40.0, 70.0, 120),
]

INITIAL_BUYER_PAISE = 10_000_000  # Rs. 1,00,000.00

_POSTGRES_AVAILABLE: Optional[bool] = None
_POSTGRES_LAST_FAIL_TIME: float = 0.0
_POSTGRES_FAIL_COOLDOWN: float = 15.0


def is_postgres() -> bool:
    global _POSTGRES_AVAILABLE, _POSTGRES_LAST_FAIL_TIME
    if _POSTGRES_AVAILABLE is False:
        if time.time() - _POSTGRES_LAST_FAIL_TIME < _POSTGRES_FAIL_COOLDOWN:
            return False
        _POSTGRES_AVAILABLE = None
    if "DATABASE_URL" not in os.environ:
        return False
    db_target = os.environ["DATABASE_URL"].strip()
    return db_target.startswith("postgresql://") or db_target.startswith("postgres://")


class PostgresCursorWrapper:
    def __init__(self, raw_cursor):
        self._cur = raw_cursor
        self.lastrowid: Optional[int] = None

    def execute(self, query: str, params: Any = None):
        if "?" in query:
            clean_query = query.replace("%", "%%").replace("?", "%s")
        else:
            clean_query = query
        clean_query = clean_query.replace("datetime('now')", "CURRENT_TIMESTAMP")
        trimmed = clean_query.strip()
        if trimmed.upper().startswith("INSERT INTO") and "RETURNING" not in trimmed.upper():
            lower_q = trimmed.lower()
            if any(
                t in lower_q
                for t in [
                    "readings",
                    "custody_events",
                    "wallet_transactions",
                    "spoilage_reports",
                    "batch_documents",
                    "batch_reviews",
                    "device_assignments",
                    "device_telemetry",
                ]
            ):
                clean_query = trimmed.rstrip("; ") + " RETURNING id"
                self._cur.execute(clean_query, params)
                res = self._cur.fetchone()
                if res:
                    self.lastrowid = res.get("id") if isinstance(res, dict) else res[0]
                return self

        self._cur.execute(clean_query, params)
        return self

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()

    def close(self):
        if hasattr(self._cur, "close"):
            self._cur.close()

    def __iter__(self):
        return iter(self._cur)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()


class PostgresConnectionWrapper:
    def __init__(self, raw_conn):
        self._conn = raw_conn

    def cursor(self):
        from psycopg.rows import dict_row
        return PostgresCursorWrapper(self._conn.cursor(row_factory=dict_row))

    def execute(self, query: str, params: Any = None):
        cur = self.cursor()
        cur.execute(query, params)
        return cur

    def executescript(self, sql_script: str):
        with self._conn.cursor() as cur:
            cur.execute(sql_script)
        self._conn.commit()

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        try:
            if not self._conn.closed:
                import psycopg.pq
                status = self._conn.info.transaction_status
                if status == psycopg.pq.TransactionStatus.INTRANS:
                    self._conn.commit()
                elif status == psycopg.pq.TransactionStatus.INERROR:
                    self._conn.rollback()
        except Exception as e:
            logger.warning("Finalising PostgreSQL transaction before close failed: %s", e)
        self._conn.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type is not None:
            self.rollback()
        else:
            self.commit()
        self.close()


def get_db_path() -> pathlib.Path:
    override = os.getenv("SQLITE_DB_PATH")
    return pathlib.Path(override) if override else DB_PATH


def get_connection(db_path: Optional[str | pathlib.Path] = None):
    global _POSTGRES_AVAILABLE, _POSTGRES_LAST_FAIL_TIME
    if is_postgres():
        try:
            import psycopg
            from psycopg.rows import dict_row
            db_url = os.environ["DATABASE_URL"]
            raw_conn = psycopg.connect(db_url, row_factory=dict_row, connect_timeout=5)
            _POSTGRES_AVAILABLE = True
            return PostgresConnectionWrapper(raw_conn)
        except Exception as e:
            _POSTGRES_AVAILABLE = False
            _POSTGRES_LAST_FAIL_TIME = time.time()
            logger.warning("PostgreSQL unavailable (%s); falling back to local SQLite", e)

    target = pathlib.Path(db_path) if db_path else get_db_path()
    conn = sqlite3.connect(target, timeout=10.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


async def run_db(fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    """Execute synchronous WAL-mode SQLite/PG work off the FastAPI event loop."""
    return await asyncio.to_thread(fn, *args, **kwargs)


def _seed_role_wallets_and_policies(conn, is_pg: bool = False) -> None:
    for role_key in ("admin", "farmer", "logistics", "darkstore", "consumer"):
        bal = INITIAL_BUYER_PAISE if role_key in ("logistics", "darkstore", "consumer") else 0
        if is_pg:
            conn.execute(
                """
                INSERT INTO role_wallets (role, display_name, onchain_role, address, balance_paise)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (role) DO NOTHING
                """,
                (role_key, ROLE_LABELS[role_key], ROLE_TO_ONCHAIN_MAP[role_key], PARTICIPANT_ADDRESSES[role_key], bal),
            )
        else:
            conn.execute(
                """
                INSERT OR IGNORE INTO role_wallets (role, display_name, onchain_role, address, balance_paise)
                VALUES (?, ?, ?, ?, ?)
                """,
                (role_key, ROLE_LABELS[role_key], ROLE_TO_ONCHAIN_MAP[role_key], PARTICIPANT_ADDRESSES[role_key], bal),
            )

    for crop_name, min_t, max_t, min_h, max_h, shelf in DEFAULT_POLICIES:
        if is_pg:
            conn.execute(
                """
                INSERT INTO policy (crop_name, min_temp_c, max_temp_c, min_humidity, max_humidity, shelf_life_days)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (crop_name) DO NOTHING
                """,
                (crop_name, min_t, max_t, min_h, max_h, shelf),
            )
        else:
            conn.execute(
                """
                INSERT OR IGNORE INTO policy (crop_name, min_temp_c, max_temp_c, min_humidity, max_humidity, shelf_life_days)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (crop_name, min_t, max_t, min_h, max_h, shelf),
            )


def _migrate_legacy_sqlite(conn: sqlite3.Connection) -> None:
    """Upgrade an existing SQLite DB cleanly when Stage 0 columns are missing."""
    existing_tables = {
        r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    }
    if "batches" in existing_tables:
        cols = {r[1] for r in conn.execute("PRAGMA table_info(batches)").fetchall()}
        if "active_price_paise" not in cols:
            # Legacy v1 DB: recreate clean v2 projection tables (batches/events/readings)
            for t in [
                "quarantine", "spoilage_incidents", "users", "telemetry_history",
                "audit_trail", "replay_events", "replay_latest_timestamps",
                "batch_reviews", "batch_documents", "custody_events", "readings", "batches", "policy",
            ]:
                if t in existing_tables:
                    conn.execute(f"DROP TABLE IF EXISTS {t}")


def _migrate_legacy_postgres(conn: PostgresConnectionWrapper) -> None:
    """Non-destructively add Stage 0 V2 columns to existing Supabase/PostgreSQL tables without deleting rows."""
    existing_tables_rows = conn.execute(
        """
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public'
        """
    ).fetchall()
    existing_tables = {
        r["table_name"] if isinstance(r, dict) else r[0] for r in existing_tables_rows
    }

    alters = []
    if "batches" in existing_tables:
        alters.extend([
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS category VARCHAR(50) NOT NULL DEFAULT 'vegetables';",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS quantity_kg DOUBLE PRECISION NOT NULL DEFAULT 500.0;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS farmer_name VARCHAR(100) NOT NULL DEFAULT 'Farmer';",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS farmer_base_price_paise BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS active_price_paise BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS current_state VARCHAR(32) NOT NULL DEFAULT 'REGISTERED';",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS current_holder_role VARCHAR(32) NOT NULL DEFAULT 'farmer';",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS current_holder_address VARCHAR(66);",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS is_spoiled INTEGER NOT NULL DEFAULT 0;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS total_spoilage_deduction_paise BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS shelf_life_days INTEGER NOT NULL DEFAULT 7;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS intake_at TEXT;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS expires_at TEXT;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS created_tx_hash VARCHAR(66);",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS created_block_number INTEGER;",
            "ALTER TABLE batches ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;",
        ])
    if "custody_events" in existing_tables:
        alters.extend([
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS from_role VARCHAR(32);",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS to_role VARCHAR(32) NOT NULL DEFAULT 'farmer';",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS from_holder VARCHAR(100);",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS to_holder VARCHAR(100) NOT NULL DEFAULT 'Farmer';",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS from_address VARCHAR(66);",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS to_address VARCHAR(66);",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS state VARCHAR(32) NOT NULL DEFAULT 'REGISTERED';",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS price_paise BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS asking_price_paise BIGINT NOT NULL DEFAULT 0;",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS tx_hash VARCHAR(66);",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS block_number INTEGER;",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS gas_used INTEGER DEFAULT 0;",
            "ALTER TABLE custody_events ADD COLUMN IF NOT EXISTS occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;",
        ])
    if "readings" in existing_tables:
        alters.extend([
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS device_id VARCHAR(100);",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS record_hash VARCHAR(100);",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS tamper INTEGER DEFAULT 0;",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS shock_delta INTEGER DEFAULT 0;",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS tx_hash VARCHAR(66);",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS block_number INTEGER;",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS measured_at TEXT;",
            "ALTER TABLE readings ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;",
        ])
    if "policy" in existing_tables:
        alters.append("ALTER TABLE policy ADD COLUMN IF NOT EXISTS shelf_life_days INTEGER NOT NULL DEFAULT 7;")
    if "batch_documents" in existing_tables:
        alters.append("ALTER TABLE batch_documents ADD COLUMN IF NOT EXISTS block_number INTEGER;")
    if "batch_reviews" in existing_tables:
        alters.extend([
            "ALTER TABLE batch_reviews ADD COLUMN IF NOT EXISTS freshness_score INTEGER;",
            "ALTER TABLE batch_reviews ADD COLUMN IF NOT EXISTS reviewer_address VARCHAR(66);",
        ])

    if alters:
        conn.executescript("\n".join(alters))


def init_db(db_path: Optional[str | pathlib.Path] = None) -> pathlib.Path | str:
    if is_postgres():
        db_url = os.environ["DATABASE_URL"]
        try:
            conn = get_connection()
            if isinstance(conn, PostgresConnectionWrapper):
                _migrate_legacy_postgres(conn)
                if MIGRATION_PATH.exists():
                    with open(MIGRATION_PATH, "r", encoding="utf-8") as f:
                        conn.executescript(f.read())
                _seed_role_wallets_and_policies(conn, is_pg=True)
                conn.commit()
                conn.close()
                return db_url
            conn.close()
        except Exception as e:
            logger.error("PostgreSQL init failed (%s); falling back to SQLite", e)

    target = pathlib.Path(db_path) if db_path else get_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(target, timeout=10.0) as conn:
        _migrate_legacy_sqlite(conn)
        conn.executescript(SQLITE_SCHEMA)
        _seed_role_wallets_and_policies(conn, is_pg=False)
        conn.commit()
    return target


def reset_system_data(preserve_policies: bool = True, db_path: Optional[str | pathlib.Path] = None) -> dict:
    """Clears all batches, custody events, wallet transactions, spoilage reports, readings,
    documents, reviews, and device links, and restores baseline role wallet balances."""
    tables_to_clear = [
        "spoilage_reports",
        "wallet_transactions",
        "readings",
        "batch_reviews",
        "batch_documents",
        "custody_events",
        "batches",
        "device_telemetry",
        "device_assignments",
    ]
    counts = {}
    conn = get_connection(db_path=db_path)
    try:
        is_pg = isinstance(conn, PostgresConnectionWrapper)
        if not is_pg:
            conn.execute("PRAGMA foreign_keys = OFF")

        for table in tables_to_clear:
            try:
                row = conn.execute(f"SELECT COUNT(*) as cnt FROM {table}").fetchone()
                counts[table] = int(row["cnt"] if row else 0)
                if is_pg:
                    conn.execute(f"TRUNCATE TABLE {table} CASCADE")
                else:
                    conn.execute(f"DELETE FROM {table}")
            except Exception as e:
                logger.debug("Clear table %s skipped: %s", table, e)
                counts[table] = 0

        if not is_pg:
            conn.execute(
                "DELETE FROM sqlite_sequence WHERE name IN ('custody_events','wallet_transactions','spoilage_reports','readings','batch_documents','batch_reviews','device_assignments','device_telemetry')"
            )
            conn.execute("PRAGMA foreign_keys = ON")

        # Restore baseline single-entity role wallets
        for role_key in ("admin", "farmer", "logistics", "darkstore", "consumer"):
            bal = INITIAL_BUYER_PAISE if role_key in ("logistics", "darkstore", "consumer") else 0
            conn.execute(
                """
                UPDATE role_wallets
                SET balance_paise = ?, total_credited_paise = 0, total_debited_paise = 0, updated_at = datetime('now')
                WHERE role = ?
                """,
                (bal, role_key),
            )

        if preserve_policies:
            _seed_role_wallets_and_policies(conn, is_pg=is_pg)

        conn.commit()
    finally:
        conn.close()

    return {
        "success": True,
        "cleared_records": counts,
        "total_cleared": sum(counts.values()),
        "policies_preserved": preserve_policies,
    }
