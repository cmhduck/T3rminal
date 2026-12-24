"""Run with: python3 -m unittest discover tests"""
import http.client
import json
import sys
import tempfile
import threading
import unittest
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import app as webapp                                    # noqa: E402
from tracker import roblox, stats                       # noqa: E402
from tracker.db import DB                               # noqa: E402
from tracker.sync import METRICS, Syncer, today         # noqa: E402

KEY = "k" * 40


def ago(n):
    return (today() - timedelta(days=n)).isoformat()


class FakeRoblox(BaseHTTPRequestHandler):
    """Answers like the analytics API in Roblox's docs: 1 per day, or as told."""
    calls, budget, denied = [], 10000, set()

    def log_message(self, *a):
        pass

    def reply(self, code, body):
        self.send_response(code)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_GET(self):       # the finished long-running operation
        self.reply(200, {"path": "p", "done": True, "response": {"values": [
            {"breakdowns": [], "dataPoints": [{"time": ago(3) + "T00:00:00Z", "value": 5}]}]}})

    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        uid = int(self.path.split("/universes/")[1].split("/")[0])
        FakeRoblox.calls.append((uid, q))
        if self.headers["x-api-key"] != KEY:
            return self.reply(401, {"errors": [{"code": 0, "message": "Invalid API Key"}]})
        if uid in self.denied:
            return self.reply(401, {"errors": [{"code": 0, "message": "Unauthorized"}]})
        a, b = (date.fromisoformat(q[k][:10]) for k in ("startTime", "endTime"))
        if (b - a).days > self.budget:
            return self.reply(429, {"path": "p", "done": True, "error": {"code": 3000, "message": "budget"}})
        if q["metric"] == "PayingUsers":
            return self.reply(202, {"path": "v1/op", "done": False})
        points = [{"time": (a + timedelta(days=i)).isoformat() + "T00:00:00Z", "value": 1}
                  for i in range((b - a).days)]
        values = [{"breakdowns": [], "dataPoints": points}]
        if q.get("breakdown"):
            values = [{"breakdowns": [{"dimension": "RevenueSource", "value": v}], "dataPoints": points}
                      for v in ("Pass", "DevProduct")]
        self.reply(200, {"path": "p", "done": True, "response": {"values": values}})


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.db = DB(Path(self.tmp.name) / "t.db")

    def game(self, uid=1, age=500):
        self.db.add_game({"universe_id": uid, "name": "G%d" % uid, "creator": "me", "created": ago(age)}, uid)

    def revenue(self, values, uid=1):
        with self.db.write() as c:
            c.executemany("INSERT INTO metrics VALUES (?,?,?,?)",
                          [(uid, "DailyRevenue", d, v) for d, v in values.items()])

    def entry(self, kind, n, robux=0, usd=0, at=0, uid=None):
        with self.db.write() as c:
            c.execute("INSERT INTO ledger (day, kind, robux, usd, universe_id, created_at) VALUES (?,?,?,?,?,?)",
                      (ago(n), kind, robux, usd, uid, at))


class SyncTest(Base):
    def setUp(self):
        super().setUp()
        srv = HTTPServer(("127.0.0.1", 0), FakeRoblox)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        p = mock.patch.object(roblox, "ANALYTICS", "http://127.0.0.1:%d/" % srv.server_port)
        p.start()
        self.addCleanup(p.stop)
        FakeRoblox.calls, FakeRoblox.budget, FakeRoblox.denied = [], 10000, set()
        self.sync = Syncer(self.db)

    def run_sync(self, key=KEY):
        self.sync.analytics(roblox.Analytics(key, gap=0))

    def count(self, metric):
        return self.db.rows("SELECT COUNT(*) n FROM metrics WHERE metric=?", (metric,))[0]["n"]

    def test_loads_history_then_only_recent_days(self):
        self.game(age=500)
        self.run_sync()
        self.assertEqual(self.count("DailyRevenue"), 500)       # back to launch, in two chunks
        self.assertEqual(self.count("DailyActiveUsers"), 365)
        self.assertEqual(self.count("PayingUsers"), 1)          # came through a polled operation
        self.assertEqual(len(self.db.rows("SELECT DISTINCT source FROM sources")), 2)
        FakeRoblox.calls = []
        self.run_sync()
        self.assertEqual(len(FakeRoblox.calls), len(METRICS) + 1)
        self.assertTrue(all(q["startTime"][:10] == ago(14) for _, q in FakeRoblox.calls))
        self.assertEqual(self.count("DailyRevenue"), 500)       # re-fetched days aren't doubled

    def test_splits_queries_that_are_over_budget(self):
        FakeRoblox.budget = 100
        self.game(age=200)
        self.run_sync()
        self.assertEqual(self.count("DailyRevenue"), 200)

    def test_one_denied_game_does_not_block_others(self):
        self.game(1), self.game(2)
        FakeRoblox.denied = {1}
        with self.assertRaisesRegex(roblox.RobloxError, "Some analytics"):
            self.run_sync()
        self.assertIn("can't read", stats.game(self.db, 1, 30)["errors"][0])
        self.assertEqual(stats.game(self.db, 2, 30)["errors"], [])
        self.assertEqual(sum(u == 1 for u, _ in FakeRoblox.calls), 1)

    def test_bad_key_stops_at_once(self):
        self.game()
        with self.assertRaisesRegex(roblox.RobloxError, "rejected your API key"):
            self.run_sync("wrong")
        self.assertEqual(len(FakeRoblox.calls), 1)


class StatsTest(Base):
    def test_change_compares_equal_stretches_when_latest_days_are_missing(self):
        # Last two days aren't in yet, so 5 days now must be compared with 5 before.
        self.game()
        self.revenue({ago(n): 200 if n <= 6 else 100 for n in range(2, 40)})
        r = stats.overview(self.db, 7)["robux"]
        self.assertEqual(r["value"], 1000)
        self.assertAlmostEqual(r["change"], 100)

    def test_no_change_shown_without_enough_history(self):
        self.game()
        self.revenue({ago(n): 10 for n in range(0, 20)})
        self.assertIsNone(stats.overview(self.db, 30)["robux"]["change"])

    def test_estimated_balance(self):
        self.game()
        self.revenue({ago(n): 1000 for n in range(1, 51)})
        self.entry("cashout", 10, 30000, 114)
        self.entry("cost", 5, 2000, 20)
        self.entry("earning", 3, 500)
        m = stats.overview(self.db, 7)["money"]
        self.assertEqual((m["balance"], m["paid_usd"], m["costs_usd"]), (18500, 114, 20))

    def test_entered_balance_counts_forward(self):
        self.game()
        self.revenue({ago(n): 1000 for n in range(1, 51)})
        for k, v in (("balance", 5000), ("balance_day", ago(3)), ("balance_at", 100)):
            self.db.set(k, v)
        self.entry("cashout", 10, 30000, at=200)    # dated before the balance: already in it
        self.entry("earning", 3, 70, at=50)         # same day, logged before: already in it
        self.entry("earning", 3, 7, at=150)         # same day, logged after
        self.entry("cost", 1, 100, at=200)
        self.assertEqual(stats.overview(self.db, 7)["money"]["balance"], 5000 + 2000 + 7 - 100)

    def test_entries_stay_when_a_game_is_removed(self):
        self.game()
        self.entry("earning", 2, 900, uid=1)
        self.assertEqual(stats.overview(self.db, 7)["games"][0]["robux"]["value"], 900)
        self.db.remove_game(1)
        self.assertEqual(stats.overview(self.db, 7)["robux"]["value"], 900)


class WebTest(Base):
    def setUp(self):
        super().setUp()
        self.app = webapp.App(self.db, is_demo=False)
        self.app.sync.enabled = False
        srv = ThreadingHTTPServer(("127.0.0.1", 0), BaseHTTPRequestHandler)
        self.port = srv.server_port
        srv.RequestHandlerClass = webapp.handler(self.app, self.port)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)

    def call(self, method, path, body=None, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.port)
        h = {"Host": "localhost:%d" % self.port, "Content-Type": "application/json"}
        h.update({k.replace("_", "-"): v for k, v in headers.items()})
        c.request(method, path, json.dumps(body) if body is not None else None, h)
        r = c.getresponse()
        out = r.status, r.read().decode()
        c.close()
        return out

    def test_key_is_saved_but_never_sent_back(self):
        self.assertEqual(self.call("POST", "/api/settings", {"api_key": " " + KEY + "\n"})[0], 200)
        self.assertEqual(self.db.get("api_key"), KEY)
        for path in ("/api/overview", "/api/status"):
            code, text = self.call("GET", path)
            self.assertEqual(code, 200)
            self.assertNotIn(KEY, text)

    def test_other_sites_are_refused(self):
        self.assertEqual(self.call("GET", "/api/overview", Host="evil.example")[0], 403)
        self.assertEqual(self.call("DELETE", "/api/key", Origin="https://evil.example")[0], 403)
        self.assertEqual(self.call("POST", "/api/refresh", {}, Content_Type="text/plain")[0], 400)
        self.assertEqual(self.call("GET", "/../app.py")[0], 404)

    def test_passcode_guards_everything_but_the_page_itself(self):
        self.app.lock = webapp.Lock(self.db)
        phone = {"Host": "192.168.1.20:8787"}
        self.assertEqual(self.call("GET", "/", **phone)[0], 200)
        for method, path in (("GET", "/api/overview"), ("GET", "/api/status"), ("DELETE", "/api/key"),
                             ("POST", "/api/refresh"), ("POST", "/api/settings"), ("GET", "/api/login")):
            self.assertEqual(self.call(method, path, {}, **phone)[0], 401, path)
        self.assertEqual(self.call("GET", "/api/status", Cookie="stud_session=guess", **phone)[0], 401)
        good = "stud_session=" + self.app.lock.session
        self.assertEqual(self.call("GET", "/api/status", Cookie=good, **phone)[0], 200)
        self.assertEqual(self.call("POST", "/api/refresh", {}, Cookie=good,
                                   Origin="http://evil.example", **phone)[0], 403)
        self.assertEqual(self.call("POST", "/api/refresh", {}, Cookie=good, Origin="https://pc.example",
                                   X_Forwarded_Host="pc.example", **phone)[0], 200)
        webapp.Lock(self.db, renew=True)
        self.app.lock = webapp.Lock(self.db)
        self.assertEqual(self.call("GET", "/api/status", Cookie=good, **phone)[0], 401)

    def test_passcode_sign_in_and_lockout(self):
        lock = self.app.lock = webapp.Lock(self.db)
        spaced = lock.passcode[:4] + " " + lock.passcode[4:]
        code, text = self.call("POST", "/api/login", {"passcode": spaced})
        self.assertEqual(code, 200)
        self.assertNotIn(lock.session, text)        # only ever in the HttpOnly cookie
        for _ in range(5):
            self.assertIn("isn't right", self.call("POST", "/api/login", {"passcode": "x"})[1])
        self.assertIn("Too many", self.call("POST", "/api/login", {"passcode": spaced})[1])
        lock.until = 0
        self.assertEqual(self.call("POST", "/api/login", {"passcode": spaced})[0], 200)

    def test_entry_validation(self):
        good = {"kind": "cost", "day": ago(0), "usd": "12.50"}
        self.assertEqual(self.call("POST", "/api/ledger", good)[0], 200)
        for bad in ({"day": "nope"}, {"day": ago(-5)}, {"usd": "-1"}, {"usd": "nan"}, {"usd": ""}, {"kind": "x"}):
            self.assertEqual(self.call("POST", "/api/ledger", dict(good, **bad))[0], 400, bad)
        self.assertEqual(len(self.db.rows("SELECT * FROM ledger")), 1)


if __name__ == "__main__":
    unittest.main()
