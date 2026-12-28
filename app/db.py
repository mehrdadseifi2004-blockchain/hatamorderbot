"""SQLite storage for orders, files and settings (stdlib only)."""
import random
import sqlite3
import string
from datetime import datetime, timezone

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    telegram_id INTEGER NOT NULL,
    username TEXT DEFAULT '',
    service_id TEXT NOT NULL,
    service_title TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    style TEXT DEFAULT '',
    description TEXT NOT NULL,
    urgency TEXT DEFAULT 'عادی',
    budget TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'در حال بررسی',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    filename TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    size INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def connect():
    conn = sqlite3.connect(config.DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    config.UPLOAD_DIR.mkdir(exist_ok=True)
    with connect() as conn:
        conn.executescript(SCHEMA)
        conn.execute(
            "INSERT OR IGNORE INTO settings(key, value) VALUES ('channel_membership_required', '1')"
        )
        if config.DEMO_MODE and conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0] == 0:
            _seed_demo(conn)


def _code():
    return "HT-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=6))


def _seed_demo(conn):
    """Demo orders mirroring the screenshots (other customers, so
    «سفارش‌های من» starts empty like in the screenshots)."""
    demo = [
        # code, telegram_id, service, name, urgency, created, files
        ("HT-XVVPK4", 2001, "recording", "علیرضا وفاخواه", "عادی", "2026-12-28T10:00:00", 0),
        ("HT-6T6Q3W", 2002, "full-package", "منش", "عادی", "2026-12-27T10:00:00", 1),
        ("HT-A5XXCY", 2003, "mix-master", "احسان عابدی", "فوری", "2026-12-27T09:00:00", 2),
    ]
    titles = {s["id"]: s["title"] for s in config.SERVICES}
    for code, tid, sid, name, urgency, created, nfiles in demo:
        cur = conn.execute(
            """INSERT INTO orders(code, telegram_id, service_id, service_title, name,
               phone, style, description, urgency, budget, status, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            (code, tid, sid, titles[sid], name, "09120000000", "پاپ",
             "سفارش نمونه (دمو)", urgency, config.BUDGET_OPTIONS[1],
             config.STATUSES[0], created),
        )
        for i in range(nfiles):
            conn.execute(
                "INSERT INTO order_files(order_id, filename, stored_name, size) VALUES (?,?,?,?)",
                (cur.lastrowid, f"demo-sample-{i+1}.mp3", "", 0),
            )


def create_order(user, service, fields):
    with connect() as conn:
        for _ in range(10):
            code = _code()
            try:
                cur = conn.execute(
                    """INSERT INTO orders(code, telegram_id, username, service_id,
                       service_title, name, phone, style, description, urgency,
                       budget, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (code, user["id"], user.get("username", ""), service["id"],
                     service["title"], fields["name"], fields["phone"],
                     fields.get("style", ""), fields["description"],
                     fields.get("urgency", "عادی"), fields.get("budget", ""),
                     config.STATUSES[0],
                     datetime.now(timezone.utc).isoformat(timespec="seconds")),
                )
                return cur.lastrowid, code
            except sqlite3.IntegrityError:
                continue
    raise RuntimeError("could not allocate order code")


def add_file(order_id, filename, stored_name, size):
    with connect() as conn:
        conn.execute(
            "INSERT INTO order_files(order_id, filename, stored_name, size) VALUES (?,?,?,?)",
            (order_id, filename, stored_name, size),
        )


def _rows_to_orders(conn, rows):
    orders = []
    for r in rows:
        o = dict(r)
        o["files"] = [dict(f) for f in conn.execute(
            "SELECT id, filename, size FROM order_files WHERE order_id=?", (o["id"],))]
        o["status_index"] = config.STATUSES.index(o["status"]) if o["status"] in config.STATUSES else 0
        orders.append(o)
    return orders


def orders_for_user(telegram_id):
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM orders WHERE telegram_id=? ORDER BY id DESC", (telegram_id,)
        ).fetchall()
        return _rows_to_orders(conn, rows)


def all_orders():
    with connect() as conn:
        rows = conn.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
        return _rows_to_orders(conn, rows)


def get_order(order_id):
    with connect() as conn:
        row = conn.execute("SELECT * FROM orders WHERE id=?", (order_id,)).fetchone()
        return _rows_to_orders(conn, [row])[0] if row else None


def set_status(order_id, status):
    with connect() as conn:
        conn.execute("UPDATE orders SET status=? WHERE id=?", (status, order_id))


def get_file(file_id):
    with connect() as conn:
        row = conn.execute(
            """SELECT f.*, o.telegram_id FROM order_files f
               JOIN orders o ON o.id = f.order_id WHERE f.id=?""", (file_id,)
        ).fetchone()
        return dict(row) if row else None


def get_setting(key, default=""):
    with connect() as conn:
        row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row["value"] if row else default


def set_setting(key, value):
    with connect() as conn:
        conn.execute(
            "INSERT INTO settings(key, value) VALUES (?,?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value", (key, value))
