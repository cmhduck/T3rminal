"""Background sync: live stats every 10 minutes, analytics every 6 hours."""
import threading
import time
from datetime import date, datetime, timedelta, timezone

from . import roblox

SNAPSHOT_EVERY = 10 * 60
ANALYTICS_EVERY = 6 * 3600
RECHECK_DAYS = 14          # recent days can still be revised, so fetch them again
CHUNK_DAYS = 365           # daily data is capped at two years per query

# metric name in Roblox's API -> days of history to load the first time
METRICS = {
    "DailyRevenue": 1460,
    "DailyActiveUsers": 365,
    "Visits": 365,
    "AveragePlayTimeMinutesPerDAU": 365,
    "PayingUsers": 365,
    "ForwardD1Retention": 365,
}
SOURCES = "RevenueSource"  # stored in its own table; splits DailyRevenue


def today():
    return datetime.now(timezone.utc).date()


class Syncer:
    def __init__(self, db, enabled=True):
        self.db, self.enabled = db, enabled
        self.wake = threading.Event()
        self.want_all = False
        self.status = {"busy": False, "message": ""}
        self.errors = {}       # job name -> message, kept until that job next succeeds

    def start(self):
        if self.enabled:
            threading.Thread(target=self._loop, daemon=True).start()

    def refresh(self):
        self.want_all = True
        if self.enabled:
            self.status = {"busy": True, "message": "Starting"}
        self.wake.set()

    def _due(self, key, every):
        return time.time() - float(self.db.get(key, 0)) >= every

    def _loop(self):
        while True:
            self.wake.clear()
            force, self.want_all = self.want_all, False
            self.run(force)
            self.status = {"busy": False, "message": ""}
            self.wake.wait(60)

    def run(self, force=False):
        if force or self._due("last_snapshot", SNAPSHOT_EVERY):
            self.status = {"busy": True, "message": "Checking live players"}
            self._job("live", self.snapshot)
        key = self.db.get("api_key")
        if not key:
            self.errors.pop("analytics", None)
        elif force or self._due("last_analytics", ANALYTICS_EVERY):
            self.status = {"busy": True, "message": "Loading analytics"}
            # Counted from the start, so a failing key isn't retried every minute.
            self.db.set("last_analytics", int(time.time()))
            self._job("analytics", lambda: self.analytics(roblox.Analytics(key)))

    def _job(self, name, fn):
        try:
            fn()
            self.errors.pop(name, None)
        except roblox.RobloxError as e:
            self.errors[name] = str(e)
        except Exception as e:  # keep the loop alive whatever happens
            self.errors[name] = "Sync failed: %r" % e

    def snapshot(self):
        ids = [g["universe_id"] for g in self.db.rows("SELECT universe_id FROM games")]
        now = int(time.time())
        if ids:
            stats = roblox.game_stats(ids)
            with self.db.write() as c:
                # Re-check the list: a game may have been removed meanwhile.
                kept = {r[0] for r in c.execute("SELECT universe_id FROM games")}
                for uid, s in stats.items():
                    if uid not in kept:
                        continue
                    c.execute("INSERT OR REPLACE INTO snapshots VALUES (?,?,?,?,?,?,?)",
                              (uid, now, s["playing"], s["visits"], s["favorites"], s["up"], s["down"]))
                    c.execute("UPDATE games SET name=?, creator=?, icon=COALESCE(?, icon), "
                              "place_id=?, created=? WHERE universe_id=?",
                              (s["name"], s["creator"], s["icon"], s["place_id"], s["created"], uid))
        self.db.set("last_snapshot", now)

    def analytics(self, api):
        failed = 0
        games = self.db.rows("SELECT * FROM games ORDER BY added_at")
        for g in games:
            for metric in list(METRICS) + [SOURCES]:
                self.status["message"] = "Loading %s" % g["name"]
                try:
                    self._one(api, g, metric)
                    error = None
                except roblox.RobloxError as e:
                    if "invalid api key" in str(e).lower():
                        raise roblox.RobloxError(
                            "Roblox rejected your API key. Create a new one and paste it in Settings.")
                    error, failed = str(e), failed + 1
                    denied = e.status in (401, 403)
                    if denied:
                        error = ("Your API key can't read this game's analytics. Add the game "
                                 "to the key's permissions on the Creator Dashboard.")
                    self._state(g["universe_id"], metric, error=error)
                    if denied:
                        break       # the other metrics would fail the same way
        if failed:
            raise roblox.RobloxError("Some analytics didn't load. Open a game to see why.")

    def _state(self, uid, metric, synced_to=None, error=None):
        with self.db.write() as c:
            if not c.execute("SELECT 1 FROM games WHERE universe_id=?", (uid,)).fetchone():
                return
            c.execute("INSERT OR IGNORE INTO sync_state VALUES (?,?,NULL,NULL)", (uid, metric))
            c.execute("UPDATE sync_state SET synced_to=COALESCE(?, synced_to), error=? "
                      "WHERE universe_id=? AND metric=?", (synced_to, error, uid, metric))

    def _one(self, api, game, metric):
        uid, end = game["universe_id"], today()
        start = end - timedelta(days=METRICS.get(metric, 365))
        if game["created"]:
            start = max(start, date.fromisoformat(game["created"]))
        done = self.db.rows("SELECT synced_to FROM sync_state WHERE universe_id=? AND metric=?",
                            (uid, metric))
        if done and done[0]["synced_to"]:
            start = max(start, date.fromisoformat(done[0]["synced_to"]) - timedelta(days=RECHECK_DAYS))
        chunk = CHUNK_DAYS
        while start < end:
            stop = min(start + timedelta(days=chunk), end)
            try:
                if metric == SOURCES:
                    points = api.daily(uid, "DailyRevenue", start, stop, breakdown=SOURCES)
                else:
                    points = api.daily(uid, metric, start, stop)
            except roblox.RobloxError as e:
                if e.code == 3000 and chunk > 30:   # over the data-point budget
                    chunk //= 2
                    continue
                raise
            with self.db.write() as c:
                if not c.execute("SELECT 1 FROM games WHERE universe_id=?", (uid,)).fetchone():
                    return
                if metric == SOURCES:
                    c.executemany("INSERT OR REPLACE INTO sources VALUES (?,?,?,?)",
                                  [(uid, d, s or "Other", v) for d, s, v in points])
                else:
                    c.executemany("INSERT OR REPLACE INTO metrics VALUES (?,?,?,?)",
                                  [(uid, metric, d, v) for d, _, v in points])
            self._state(uid, metric, synced_to=stop.isoformat())
            start = stop
        self._state(uid, metric)
