"""SQLite storage. One file, opened per call so any thread can use it."""
import sqlite3
import threading
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS games (
  universe_id INTEGER PRIMARY KEY, place_id INTEGER, name TEXT NOT NULL,
  creator TEXT, icon TEXT, created TEXT, added_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshots (
  universe_id INTEGER, ts INTEGER, playing INTEGER, visits INTEGER,
  favorites INTEGER, up INTEGER, down INTEGER,
  PRIMARY KEY (universe_id, ts)
);
CREATE TABLE IF NOT EXISTS metrics (
  universe_id INTEGER, metric TEXT, day TEXT, value REAL,
  PRIMARY KEY (universe_id, metric, day)
);
CREATE TABLE IF NOT EXISTS sources (
  universe_id INTEGER, day TEXT, source TEXT, value REAL,
  PRIMARY KEY (universe_id, day, source)
);
CREATE TABLE IF NOT EXISTS sync_state (
  universe_id INTEGER, metric TEXT, synced_to TEXT, error TEXT,
  PRIMARY KEY (universe_id, metric)
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('earning', 'cashout', 'cost')),
  robux INTEGER NOT NULL DEFAULT 0, usd REAL NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', universe_id INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
"""


class DB:
    def __init__(self, path):
        self.path = str(path)
        self._write = threading.Lock()
        with self.write() as c:
            c.execute("PRAGMA journal_mode=WAL")
            c.executescript(SCHEMA)

    def _open(self):
        c = sqlite3.connect(self.path, timeout=15)
        c.row_factory = sqlite3.Row
        return c

    @contextmanager
    def write(self):
        with self._write:
            c = self._open()
            try:
                with c:
                    yield c
            finally:
                c.close()

    def rows(self, sql, args=()):
        c = self._open()
        try:
            return [dict(r) for r in c.execute(sql, args)]
        finally:
            c.close()

    def get(self, key, default=None):
        r = self.rows("SELECT value FROM settings WHERE key=?", (key,))
        return r[0]["value"] if r else default

    def set(self, key, value):
        with self.write() as c:
            if value is None:
                c.execute("DELETE FROM settings WHERE key=?", (key,))
            else:
                c.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key, str(value)))

    def add_game(self, g, now):
        with self.write() as c:
            c.execute(
                "INSERT OR IGNORE INTO games VALUES (?,?,?,?,?,?,?)",
                (g["universe_id"], g.get("place_id"), g["name"], g.get("creator"),
                 g.get("icon"), g.get("created"), now))

    def add_snapshot(self, g, now):
        with self.write() as c:
            c.execute("INSERT OR REPLACE INTO snapshots VALUES (?,?,?,?,?,?,?)",
                      (g["universe_id"], now, g["playing"], g["visits"], g["favorites"], g["up"], g["down"]))

    def remove_game(self, uid):
        with self.write() as c:
            for t in ("games", "snapshots", "metrics", "sources", "sync_state"):
                c.execute("DELETE FROM %s WHERE universe_id=?" % t, (uid,))
            c.execute("UPDATE ledger SET universe_id=NULL WHERE universe_id=?", (uid,))
