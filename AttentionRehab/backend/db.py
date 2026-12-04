"""SQLite 数据访问层：连接、建表、迁移与上传目录。"""
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "attention_rehab.db")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")

SCHEMA = """
CREATE TABLE IF NOT EXISTS patients (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER,
    name        TEXT NOT NULL,
    age         INTEGER,
    gender      TEXT DEFAULT '未知',
    phone       TEXT DEFAULT '',
    note        TEXT DEFAULT '',
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessi0ons (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id          INTEGER NOT NULL,
    task_type           TEXT NOT NULL,
    level               INTEGER NOT NULL DEFAULT 1,
    duration_sec        REAL DEFAULT 0,
    total_trials        INTEGER DEFAULT 0,
    hits                INTEGER DEFAULT 0,
    misses              INTEGER DEFAULT 0,
    false_alarms        INTEGER DEFAULT 0,
    correct_rejections  INTEGER DEFAULT 0,
    mean_rt             REAL DEFAULT 0,
    rt_sd               REAL DEFAULT 0,
    accuracy            REAL DEFAULT 0,
    score               REAL DEFAULT 0,
    detail              TEXT DEFAULT '{}',
    created_at          TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_patient ON sessions(patient_id, id);

CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'patient',
    name          TEXT NOT NULL,
    created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS materials (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id  INTEGER NOT NULL,
    category    TEXT DEFAULT '其他',
    title       TEXT NOT NULL,
    content     TEXT DEFAULT '',
    file_name   TEXT DEFAULT '',
    file_path   TEXT DEFAULT '',
    status      TEXT DEFAULT '待审核',
    annotation  TEXT DEFAULT '',
    created_at  TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reports (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id    INTEGER NOT NULL,
    therapist_id  INTEGER NOT NULL,
    title         TEXT NOT NULL,
    content       TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);
"""


def get_conn():
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def db():
    conn = get_conn()
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def _migrate(conn):
    """为旧版库补齐新增列，避免破坏已有数据。"""
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(patients)")}
    if "user_id" not in cols:
        conn.execute("ALTER TABLE patients ADD COLUMN user_id INTEGER")
    if "phone" not in cols:
        conn.execute("ALTER TABLE patients ADD COLUMN phone TEXT DEFAULT ''")


def init_db():
    with db() as conn:
        conn.executescript(SCHEMA)
        _migrate(conn)


def now_str():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")
